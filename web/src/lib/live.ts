/**
 * Dane pobierane na żywo w przeglądarce (darmowe API bez klucza, z nagłówkami CORS):
 * - prognoza pogody Open-Meteo (do 16 dni naprzód),
 * - święta w kraju docelowym z Nager.Date (sklepy i część atrakcji mogą być zamknięte).
 * Wyniki zapamiętywane w pamięci strony; błąd sieci = brak sekcji, bez komunikatu.
 */
import { addDays, diffDays, todayPL } from '../../../shared/dates';

const cache = new Map<string, Promise<unknown>>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    cache.set(
      key,
      load().catch((e) => {
        cache.delete(key);
        throw e;
      }),
    );
  }
  return cache.get(key) as Promise<T>;
}

/* ---------- prognoza na weekend dla wielu miejsc (mapa) ---------- */

/** Najbliższy weekend: w sobotę i niedzielę — bieżący, w pozostałe dni — najbliższy. */
export function nextWeekend(today = todayPL()) {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const sat = dow === 6 ? today : dow === 0 ? addDays(today, -1) : addDays(today, 6 - dow);
  return { sat, sun: addDays(sat, 1) };
}

export interface WeekendWeather {
  tmax: number;
  /** Największa szansa opadu w sobotę lub niedzielę (%). */
  rain: number | null;
  sunny: boolean;
}

/** Prognoza na najbliższy weekend dla wielu punktów naraz (Open-Meteo przyjmuje listy współrzędnych). */
export function fetchWeekendWeather(points: { code: string; lat: number; lon: number }[]): Promise<Record<string, WeekendWeather>> {
  const { sat, sun } = nextWeekend();
  const start = sat < todayPL() ? todayPL() : sat;
  return cached(`w:${sat}:${points.length}`, async () => {
    const out: Record<string, WeekendWeather> = {};
    for (let i = 0; i < points.length; i += 90) {
      const chunk = points.slice(i, i + 90);
      const p = new URLSearchParams({
        latitude: chunk.map((x) => x.lat.toFixed(2)).join(','),
        longitude: chunk.map((x) => x.lon.toFixed(2)).join(','),
        daily: 'weather_code,temperature_2m_max,precipitation_probability_max',
        timezone: 'auto',
        start_date: start,
        end_date: sun,
      });
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`);
      if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
      const j = await r.json();
      const arr = (Array.isArray(j) ? j : [j]) as { daily: { weather_code: number[]; temperature_2m_max: number[]; precipitation_probability_max: (number | null)[] } }[];
      arr.forEach((x, k) => {
        const t = x.daily.temperature_2m_max.filter((v) => v != null);
        if (!t.length) return;
        const rain = Math.max(...x.daily.precipitation_probability_max.map((v) => v ?? 0));
        out[chunk[k].code] = {
          tmax: Math.round(t.reduce((a, v) => a + v, 0) / t.length),
          rain,
          sunny: x.daily.weather_code.every((c) => c <= 2) && rain < 30,
        };
      });
    }
    return out;
  });
}

/* ---------- prognoza ---------- */

export interface ForecastDay {
  date: string;
  code: number;
  tmax: number;
  tmin: number;
  /** Szansa opadu (%). */
  rain: number | null;
}

/** Ile dni naprzód sięga prognoza (Open-Meteo: 16 dni, ostatnie są mało pewne). */
export const FORECAST_DAYS = 14;

export const forecastAvailable = (from: string) => diffDays(todayPL(), from) <= FORECAST_DAYS;

export function fetchForecast(lat: number, lon: number, from: string, to: string): Promise<ForecastDay[]> {
  const today = todayPL();
  const start = from < today ? today : from;
  const end = [to, addDays(today, 15)].sort()[0];
  if (start > end) return Promise.resolve([]);
  const key = `f:${lat.toFixed(2)},${lon.toFixed(2)}:${start}:${end}`;
  return cached(key, async () => {
    const p = new URLSearchParams({
      latitude: lat.toFixed(3),
      longitude: lon.toFixed(3),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'auto',
      start_date: start,
      end_date: end,
    });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`);
    if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
    const j = (await r.json()) as {
      daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] };
    };
    return j.daily.time.map((date, i) => ({
      date,
      code: j.daily.weather_code[i],
      tmax: Math.round(j.daily.temperature_2m_max[i]),
      tmin: Math.round(j.daily.temperature_2m_min[i]),
      rain: j.daily.precipitation_probability_max[i] ?? null,
    }));
  });
}

/** Kody pogody WMO → krótki opis i rodzaj ikony. */
export function weatherLabel(code: number): { text: string; icon: 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm' } {
  if (code === 0) return { text: 'słonecznie', icon: 'sun' };
  if (code <= 2) return { text: 'częściowo słonecznie', icon: 'partly' };
  if (code === 3) return { text: 'pochmurno', icon: 'cloud' };
  if (code <= 48) return { text: 'mgła', icon: 'fog' };
  if (code <= 57) return { text: 'mżawka', icon: 'rain' };
  if (code <= 67) return { text: 'deszcz', icon: 'rain' };
  if (code <= 77) return { text: 'śnieg', icon: 'snow' };
  if (code <= 82) return { text: 'przelotny deszcz', icon: 'rain' };
  if (code <= 86) return { text: 'przelotny śnieg', icon: 'snow' };
  return { text: 'burze', icon: 'storm' };
}

/* ---------- święta w kraju docelowym ---------- */

export interface DestHoliday {
  date: string;
  name: string;
  local: string;
  /** Święto tylko w części kraju (regiony). */
  regional: boolean;
}

/** Polskie nazwy najczęstszych świąt (Nager.Date podaje nazwę lokalną i angielską). */
const PL_NAMES: [RegExp, string][] = [
  [/^New Year'?s Day/i, 'Nowy Rok'],
  [/^New Year'?s Eve/i, 'Sylwester'],
  [/^Epiphany/i, 'Trzech Króli'],
  [/^Maundy Thursday/i, 'Wielki Czwartek'],
  [/^Good Friday/i, 'Wielki Piątek'],
  [/^Holy Saturday/i, 'Wielka Sobota'],
  [/^Easter Sunday|^Easter$/i, 'Wielkanoc'],
  [/^Easter Monday/i, 'Poniedziałek Wielkanocny'],
  [/^(Labour|Labor|International Workers'?) Day|^May Day/i, 'Święto Pracy'],
  [/^Ascension/i, 'Wniebowstąpienie'],
  [/^(Whit|Pentecost) Monday/i, 'Poniedziałek Zielonoświątkowy'],
  [/^(Whit Sunday|Pentecost)/i, 'Zielone Świątki'],
  [/^Corpus Christi/i, 'Boże Ciało'],
  [/^Assumption/i, 'Wniebowzięcie NMP'],
  [/^All Saints/i, 'Wszystkich Świętych'],
  [/^Immaculate Conception/i, 'Niepokalane Poczęcie NMP'],
  [/^Christmas Eve/i, 'Wigilia'],
  [/^Christmas Day|^Christmas$/i, 'Boże Narodzenie'],
  [/^(St\.? Stephen'?s Day|Boxing Day|Second Day of Christmas|Day after Christmas)/i, 'drugi dzień świąt'],
  [/Bank Holiday/i, 'dzień wolny (bank holiday)'],
  [/^Orthodox Easter Monday/i, 'prawosławny Poniedziałek Wielkanocny'],
  [/^Orthodox Easter/i, 'prawosławna Wielkanoc'],
  [/^Orthodox Christmas/i, 'prawosławne Boże Narodzenie'],
  [/^Orthodox Good Friday/i, 'prawosławny Wielki Piątek'],
  [/^Eid al-Fitr|^Eid ul-Fitr/i, 'Id al-Fitr (koniec ramadanu)'],
  [/^Eid al-Adha/i, 'Id al-Adha (Święto Ofiarowania)'],
  [/^(Islamic|Hijri) New Year/i, 'muzułmański Nowy Rok'],
  [/^(Prophet'?s Birthday|Mawlid)/i, 'urodziny Proroka'],
  [/^National Day|^Independence Day/i, 'święto narodowe'],
  [/^Republic Day/i, 'Dzień Republiki'],
  [/^Constitution Day/i, 'Święto Konstytucji'],
  [/^Midsummer Eve/i, 'wigilia nocy świętojańskiej'],
  [/^Midsummer/i, 'noc świętojańska'],
];

export const holidayPl = (h: { name: string; localName: string }) =>
  PL_NAMES.find(([re]) => re.test(h.name))?.[1] ?? h.name;

/** Święta w kraju (kod ISO, małe litery) między datami włącznie. Brak danych dla kraju = pusta lista. */
export async function fetchDestHolidays(cc: string, from: string, to: string): Promise<DestHoliday[]> {
  const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])];
  const all = await Promise.all(
    years.map((y) =>
      cached(`h:${cc}:${y}`, async () => {
        const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${y}/${cc.toUpperCase()}`);
        if (r.status === 404 || r.status === 204) return [];
        if (!r.ok) throw new Error(`Nager.Date ${r.status}`);
        const text = await r.text();
        return (text ? JSON.parse(text) : []) as { date: string; localName: string; name: string; global: boolean; types: string[] }[];
      }),
    ),
  );
  const seen = new Set<string>();
  return all
    .flat()
    .filter((h) => h.date >= from && h.date <= to && (h.types?.includes('Public') ?? true))
    .filter((h) => (seen.has(h.date + h.name) ? false : (seen.add(h.date + h.name), true)))
    .map((h) => ({ date: h.date, name: holidayPl(h), local: h.localName, regional: !h.global }));
}
