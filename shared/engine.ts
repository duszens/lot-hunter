/**
 * Silnik okazji — czysta logika, bez bazy i bez Node. Używa go serwer (dane z SQLite)
 * i statyczna strona (dane z pliku JSON wygenerowanego przez GitHub Actions).
 *
 * Dla każdego kierunku (np. KTW→STN) liczymy "typową cenę" = medianę wszystkich znanych cen
 * na tej trasie: bieżący kalendarz na najbliższe miesiące + historia zmian z ostatnich 120 dni.
 * Lot (lub para wylot + powrót) jest okazją, gdy jest wyraźnie tańszy od typowej ceny
 * albo należy do najtańszych terminów na tej trasie.
 */
import { addDays, diffDays } from './dates.ts';
import { hotelSearchLinks, ryanairReturnLink, stayWindow } from './links.ts';
import { hotelsForStay, type DealHotel, type HotelData } from './hotels.ts';
import { leaveFor, type LeaveInfo } from './holidays.ts';
import { CLIMATE } from './climate.ts';
import { SEA } from './sea.ts';
import { PRICE_LEVEL } from './price-levels.ts';
import { sunDay } from './sun.ts';
import { flightMinutes, onSiteTime, type OnSite } from './onsite.ts';
import { tripCost, type CostBreakdown, type TripSettings } from './trip.ts';
import type { FxInfo } from './static-data.ts';
import { buildConnections, type Via } from './connections.ts';
import { AIRPORT_FIX, cheapestTransit, transferOptions } from './airport-transfers.ts';

export type { OnSite } from './onsite.ts';

export interface Airport {
  code: string;
  name: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number | null;
  lon: number | null;
  tz?: string | null;
}

export type AirportRef = Pick<Airport, 'code' | 'name' | 'city' | 'country' | 'countryCode' | 'tz'>;

/** Najtańszy lot danego dnia na trasie. */
export interface Fare {
  provider: string;
  origin: string;
  dest: string;
  date: string;
  depTime: string | null;
  arrTime: string | null;
  price: number;
  prevPrice: number | null;
  carrier: string | null;
  link: string | null;
  /** Najniższa cena tego lotu widziana w historii skanów (null = brak historii). */
  minSeen?: number | null;
  /** Data pierwszej obserwacji ceny tego lotu (YYYY-MM-DD). */
  firstSeen?: string | null;
  /** Przesiadka na osobnych biletach: dwa odcinki (provider = 'diy'). */
  via?: Via;
  /** Bilet z przesiadką u przewoźnika (provider = TICKET_PROVIDER): liczba przesiadek. */
  stops?: number;
}

/** Dostawca biletów z przesiadką (jedna rezerwacja) — trzymane osobno od lotów bezpośrednich. */
export const TICKET_PROVIDER = 'tp-conn';

/** Klucz "O-D" → data → najtańszy lot (spośród dostawców). */
export type Calendars = Map<string, Map<string, Fare>>;

export interface Dataset {
  airports: Map<string, Airport>;
  calendars: Calendars;
  /** Typowa cena w jedną stronę dla każdego kierunku. */
  baselines: Map<string, number>;
  /** Ceny hoteli na terminy pobytu (opcjonalnie). */
  hotels?: HotelData;
  /** Kursy walut w krajach docelowych (kod kraju → kurs NBP). */
  fx?: Record<string, FxInfo>;
  /** Nasze lotniska wylotu (do składania przesiadek). */
  homeAirports?: string[];
  /** Bilety z przesiadką (jedna rezerwacja) z/do naszych lotnisk i ich typowe ceny. */
  tickets?: Calendars;
  ticketBaselines?: Map<string, number>;
  /** Trasy z przesiadką (liczone przy pierwszym użyciu z kalendarzy z odcinkami z lotnisk przesiadkowych). */
  connections?: { calendars: Calendars; baselines: Map<string, number> };
  /** Loty z dalszych lotnisk wylotu (Wiedeń, Budapeszt, Praga, Berlin) i ich typowe ceny — osobno, dołączane na żądanie. */
  far?: Calendars;
  farBaselines?: Map<string, number>;
  /** Loty między kierunkami (wycieczki po kilku miastach). */
  pairs?: Calendars;
}

/** Dostawcy trzymani poza głównymi kalendarzami (inaczej np. lot X → Wiedeń tworzyłby „przesiadki” do Wiednia). */
export const FAR_PROVIDER = 'ryanair-far';
export const PAIRS_PROVIDER = 'ryanair-pairs';

/** connect = tam i z powrotem z przesiadką na osobnych biletach (kierunki bez lotu bezpośredniego). */
export type TripType = 'return' | 'oneway' | 'openjaw' | 'connect';

export interface DealQuery {
  origins: string[];
  /** openjaw = objazdówka: przylot do jednego miasta, powrót z innego (60–700 km dalej) */
  tripType: TripType;
  minNights: number;
  maxNights: number;
  dateFrom?: string;
  dateTo?: string;
  maxPrice?: number;
  countries?: string[];
  dest?: string;
  weekendOnly?: boolean;
  mixAirports: boolean; // wylot z KTW, powrót do KRK (i odwrotnie)
  /** Data powrotu w zakresie (np. długi weekend). */
  backFrom?: string;
  backTo?: string;
  /** Najwyżej tyle dni urlopu (dni roboczych w czasie wyjazdu). */
  maxLeave?: number;
  /** Średnia temperatura maks. w miesiącu wyjazdu co najmniej (°C). */
  minTemp?: number;
  /** Temperatura morza co najmniej (°C) — tylko kierunki nadmorskie. */
  minSea?: number;
  /** Długość dnia co najmniej (godziny od wschodu do zachodu słońca). */
  minDaylight?: number;
  /** Najdłużej tyle minut lotu w jedną stronę (szacunek z odległości, jak w `flightMinutes`). */
  maxFlightMin?: number;
  /** Budżet na osobę: pełny koszt (loty, bagaż, dojazd, nocleg, wydatki) nie wyższy niż (zł). */
  budget?: number;
  /** Osoby, bagaż, dojazd — do pełnego kosztu wyjazdu. */
  trip?: TripSettings;
  minDiscount: number; // 0..1
  perRoute: number;
  /** Planer: wszystkie terminy (bez rozkładania wybranych okazji co najmniej tydzień od siebie). */
  allDates?: boolean;
  sort: SortKey;
  limit: number;
}

export type SortKey = 'score' | 'price' | 'date' | 'discount' | 'package' | 'combo' | 'full' | 'value';
export const SORT_KEYS: SortKey[] = ['score', 'price', 'date', 'discount', 'package', 'combo', 'full', 'value'];

export interface Leg {
  from: string;
  to: string;
  date: string;
  depTime: string | null;
  arrTime: string | null;
  price: number;
  prevPrice: number | null;
  carrier: string | null;
  provider: string;
  link: string | null;
  minSeen: number | null;
  firstSeen: string | null;
  /** Przesiadka: lotnisko, czas na przesiadkę i oba odcinki. */
  via?: { hub: AirportRef; layoverMin: number; legs: [Leg, Leg] } | null;
  /** Bilet z przesiadką u przewoźnika: liczba przesiadek (lotnisko przesiadki nieznane). */
  stops?: number;
}

export interface Weather {
  month: number; // 0–11
  tmax: number;
  rainDays: number;
  /** Godziny słońca dziennie (średnio w miesiącu). */
  sunHours: number | null;
  /** Temperatura morza w miesiącu (null = miasto nie leży nad morzem). */
  sea: number | null;
  /** Długość dnia w środku pobytu (h) i zachód słońca (czas lokalny). */
  dayHours: number | null;
  sunset: string | null;
}

/** Ceny i waluta na miejscu. */
export interface LocalInfo {
  /** Poziom cen względem Polski (1,3 = o 30% drożej). */
  priceLevel: number | null;
  priceSource: string | null;
  fx: FxInfo | null;
}

export interface Deal {
  id: string;
  tripType: TripType;
  origin: AirportRef;
  destination: AirportRef;
  returnTo: AirportRef | null;
  /** Objazdówka: lotnisko powrotu (inne niż przylotu). */
  returnFrom: AirportRef | null;
  /** Odległość między miastem przylotu i powrotu (km). */
  overlandKm: number | null;
  outbound: Leg;
  inbound: Leg | null;
  nights: number | null;
  price: number;
  typicalPrice: number;
  discount: number; // 0..1
  percentile: number; // 0 = najtańszy termin na trasie
  score: number; // 0..100
  tier: 'exceptional' | 'great' | 'good';
  priceDrop: number; // o ile spadła cena od poprzedniego skanu
  distanceKm: number | null;
  bookLink: string | null;
  stay: { checkIn: string; checkOut: string; nights: number } | null;
  hotelLinks: { label: string; url: string }[];
  /** Hotele na termin pobytu i koszt wyjazdu na osobę (lot + pół pokoju 2-os.). */
  hotel: DealHotel | null;
  /** Dni poza domem i dni urlopu (wyjazdy z powrotem). */
  leave: LeaveInfo | null;
  /** Normy pogodowe w miesiącu wyjazdu. */
  weather: Weather | null;
  /** Pełny koszt na osobę (gdy podano ustawienia wyjazdu). */
  cost: CostBreakdown | null;
  /** Realny czas na miejscu (wyjazdy z powrotem, gdy znamy godziny lotów). */
  onSite: OnSite | null;
  local: LocalInfo | null;
  /** Najtańszy dojazd z lotniska przylotu do miasta (komunikacja; bez niej taksówka). */
  cityTransfer: CityTransfer | null;
}

export interface CityTransfer {
  airport: string;
  mode: string;
  name: string;
  to: string;
  minutes: number;
  /** Cena w walucie lokalnej i w złotych (null = nie znamy). */
  price: number | null;
  currency: string;
  pln: number | null;
}

export interface RouteCalendar {
  outbound: { prices: { date: string; price: number }[]; typical: number | null };
  inbound: { prices: { date: string; price: number }[]; typical: number | null };
}

export const MIN_SAMPLES = 8;

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const haversine = (a: Airport, b: Airport) => {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
};

const ref = (a: Airport | undefined, code: string): AirportRef =>
  a
    ? { code: a.code, name: a.name, city: a.city, country: a.country, countryCode: a.countryCode, tz: a.tz ?? null }
    : { code, name: code, city: code, country: '', countryCode: '' };

/** Składa kalendarze z listy lotów: tylko przyszłe daty, najtańszy lot na dzień. */
export function buildCalendars(fares: Iterable<Fare>, today: string): Calendars {
  const cal: Calendars = new Map();
  for (const f of fares) {
    if (f.date <= today) continue;
    const key = `${f.origin}-${f.dest}`;
    const m = cal.get(key) ?? new Map<string, Fare>();
    cal.set(key, m);
    const cur = m.get(f.date);
    if (!cur || f.price < cur.price) m.set(f.date, f);
  }
  return cal;
}

/** Typowa cena dla każdego kierunku: mediana kalendarza i historii zmian cen. */
export function computeBaselines(cal: Calendars, history: { origin: string; dest: string; price: number }[]) {
  const samples = new Map<string, number[]>();
  for (const [key, m] of cal) samples.set(key, [...m.values()].map((f) => f.price));
  for (const h of history) samples.get(`${h.origin}-${h.dest}`)?.push(h.price);
  const out = new Map<string, number>();
  for (const [key, xs] of samples) if (xs.length >= MIN_SAMPLES) out.set(key, median(xs));
  return out;
}

const toLeg = (f: Fare): Leg => ({
  from: f.origin,
  to: f.dest,
  date: f.date,
  depTime: f.depTime,
  arrTime: f.arrTime,
  price: f.price,
  prevPrice: f.prevPrice,
  carrier: f.carrier,
  provider: f.provider,
  link: f.link,
  minSeen: f.minSeen ?? null,
  firstSeen: f.firstSeen ?? null,
  ...(f.stops ? { stops: f.stops } : {}),
});

/** Normy pogodowe dla kierunku w miesiącu środka pobytu, temperatura morza i długość dnia. */
export function weatherFor(dest: string, outDate: string, backDate: string | null, ap?: Airport): Weather | null {
  const c = CLIMATE[dest];
  if (!c) return null;
  const mid = backDate ? addDays(outDate, Math.floor(diffDays(outDate, backDate) / 2)) : outDate;
  const month = Number(mid.slice(5, 7)) - 1;
  // długość dnia bez strefy czasowej (szybko, do filtrów); zachód słońca dopiero dla wybranych okazji
  const sun = ap?.lat != null && ap.lon != null ? sunDay(ap.lat, ap.lon, mid) : null;
  return {
    month,
    tmax: c[month][0],
    rainDays: c[month][1],
    sunHours: c[month][2] ?? null,
    sea: SEA[dest]?.[month] ?? null,
    dayHours: sun?.hours ?? null,
    sunset: null,
  };
}

/** Poziom cen i kurs waluty w kraju kierunku. */
export function localFor(countryCode: string, fx?: Record<string, FxInfo>): LocalInfo | null {
  const pl = PRICE_LEVEL[countryCode];
  const f = fx?.[countryCode] ?? null;
  if (!pl && !f) return null;
  return { priceLevel: pl?.[0] ?? null, priceSource: pl?.[1] ?? null, fx: f };
}

/** 0–100: głównie wielkość rabatu względem typowej ceny, plus pozycja wśród terminów na trasie. */
const scoreOf = (discount: number, percentile: number) => {
  const d = Math.min(Math.max(discount, 0) / 0.7, 1);
  const p = (1 - percentile) ** 2;
  return Math.round(100 * Math.min(1, 0.7 * d + 0.3 * p));
};

const tierOf = (discount: number): Deal['tier'] =>
  discount >= 0.6 ? 'exceptional' : discount >= 0.45 ? 'great' : 'good';

/** Pozycja wartości w posortowanej tablicy (0 = najtańsza, 1 = najdroższa). */
const percentileIn = (sorted: number[], v: number) => {
  if (sorted.length <= 1) return 0;
  let lo = 0;
  while (lo < sorted.length && sorted[lo] < v) lo++;
  return lo / (sorted.length - 1);
};

const isWeekendTrip = (out: string, back: string | null) => {
  const dOut = new Date(`${out}T00:00:00Z`).getUTCDay();
  if (!back) return dOut === 4 || dOut === 5 || dOut === 6;
  const dBack = new Date(`${back}T00:00:00Z`).getUTCDay();
  const nights = diffDays(out, back);
  return [4, 5, 6].includes(dOut) && [0, 1].includes(dBack) && nights <= 4;
};

// dni urlopu zależą tylko od dat i tego, czy wylot jest wieczorem — wynik powtarza się dla tysięcy kombinacji
const leaveMemo = new Map<string, number>();
function leaveCached(out: string, dep: string | null, back: string) {
  const late = dep != null && Number(dep.slice(11, 13)) >= 17;
  const key = `${out}${late ? 'L' : ''}${back}`;
  let v = leaveMemo.get(key);
  if (v == null) {
    v = leaveFor(out, late ? `${out}T17:00` : null, back).leave;
    leaveMemo.set(key, v);
  }
  return v;
}

/** Lotniska powrotu dla objazdówki: 60–700 km od miasta przylotu, z lotami do Polski. */
function neighbours(data: Dataset, d: string, origins: Set<string>) {
  const a = data.airports.get(d);
  if (!a) return [];
  const out: string[] = [];
  for (const b of data.airports.values()) {
    if (b.code === d || origins.has(b.code)) continue;
    const km = haversine(a, b);
    if (km == null || km < 60 || km > 700) continue;
    if ([...origins].some((h) => data.calendars.has(`${b.code}-${h}`))) out.push(b.code);
  }
  return out;
}

/** Trasy z przesiadką dla zbioru danych (raz, potem z pamięci). */
export function connectionsFor(data: Dataset) {
  if (!data.connections) {
    const calendars = buildConnections(data.calendars, data.homeAirports ?? [], data.airports);
    // typowa cena przesiadki = suma typowych cen obu odcinków (z ich historii), nie mediana samych kombinacji —
    // te bywają rzadkie i drogie, co zawyżałoby rabat
    const fallback = computeBaselines(calendars, []);
    const baselines = new Map<string, number>();
    for (const [key, days] of calendars) {
      const sums = [...days.values()].flatMap((f) => {
        const a = f.via && data.baselines.get(`${f.via.first.origin}-${f.via.first.dest}`);
        const b = f.via && data.baselines.get(`${f.via.second.origin}-${f.via.second.dest}`);
        return a && b ? [a + b] : [];
      });
      const v = sums.length >= MIN_SAMPLES ? median(sums) : fallback.get(key);
      if (v) baselines.set(key, v);
    }
    // bilety z przesiadką (jedna rezerwacja): dokładamy dzień po dniu, wygrywa tańsza opcja;
    // typowa cena trasy = niższa z typowych (przesiadka „zrób to sam” albo bilet), by nie zawyżać rabatu
    if (data.tickets?.size) {
      for (const [key, days] of data.tickets) {
        // bilety mają rzadsze ceny (cache Aviasales) — typowa cena już z 4 terminów
        const prices = [...days.values()].map((f) => f.price);
        const own = prices.length >= 4 ? median(prices) : undefined;
        const m = calendars.get(key) ?? new Map<string, Fare>();
        calendars.set(key, m);
        for (const f of days.values()) {
          const cur = m.get(f.date);
          if (!cur || f.price < cur.price) m.set(f.date, f);
        }
        const tb = data.ticketBaselines?.get(key) ?? own;
        const cur = baselines.get(key);
        if (tb != null || cur != null) baselines.set(key, Math.min(tb ?? Infinity, cur ?? Infinity));
      }
    }
    data.connections = { calendars, baselines };
  }
  return data.connections;
}

export function findDeals(data: Dataset, q: DealQuery, today: string): { deals: Deal[]; candidates: number } {
  if (q.tripType === 'connect') {
    // przesiadki: te same reguły co wyjazd tam i z powrotem, ale na trasach złożonych z dwóch odcinków
    const conn = connectionsFor(data);
    const r = findDeals({ ...data, calendars: conn.calendars, baselines: conn.baselines }, { ...q, tripType: 'return' }, today);
    for (const d of r.deals) {
      d.tripType = 'connect';
      d.id = d.id.replace(/^return:/, 'connect:');
    }
    return r;
  }
  const { airports, calendars: cal, baselines: base } = data;
  const people = q.trip?.people ?? 2;
  const enriched = new Set<Deal>();
  /** Hotel, czas na miejscu i pełny koszt — liczone tylko dla okazji, które mogą trafić na listę. */
  const enrich = (x: Deal) => {
    if (enriched.has(x)) return;
    enriched.add(x);
    // objazdówka: noclegi w dwóch miastach — ceny hoteli tylko dla zwykłych wyjazdów
    if (x.tripType !== 'openjaw') {
      x.hotel = hotelsForStay(
        data.hotels,
        x.destination.code,
        x.destination.city,
        x.stay,
        { price: x.price, typical: x.typicalPrice, percentile: x.percentile },
        people,
      );
    }
    const dAp = airports.get(x.destination.code);
    if (x.inbound) {
      x.onSite = onSiteTime(x.outbound, x.inbound, airports.get(x.origin.code), dAp, airports.get(x.inbound.from));
    }
    if (x.weather && dAp?.lat != null && dAp.lon != null) {
      const mid = x.inbound ? addDays(x.outbound.date, Math.floor(diffDays(x.outbound.date, x.inbound.date) / 2)) : x.outbound.date;
      x.weather.sunset = sunDay(dAp.lat, dAp.lon, mid, dAp.tz).sunset;
    }
    x.local = localFor(x.destination.countryCode, data.fx);
    const cityT = (code: string) => {
      const ap = airports.get(code);
      if (!ap) return null;
      const o = cheapestTransit(transferOptions(code, { ...ap, lat: AIRPORT_FIX[code]?.[0] ?? ap.lat, lon: AIRPORT_FIX[code]?.[1] ?? ap.lon }, data.fx));
      return o
        ? { airport: code, mode: o.mode, name: o.name, to: o.to, minutes: o.minutes, price: o.price, currency: o.currency, pln: o.pln == null ? null : Math.round(o.pln) }
        : null;
    };
    x.cityTransfer = cityT(x.destination.code);
    if (q.trip) {
      const legs = [x.outbound, ...(x.inbound ? [x.inbound] : [])];
      // bilety z lotniska do miasta i z powrotem (objazdówka: z drugiego lotniska); taksówka dzielona na osoby w aucie
      const perPerson = (t: CityTransfer | null) =>
        t?.pln == null ? 0 : t.mode === 'taxi' ? t.pln / Math.min(4, Math.max(1, people)) : t.pln;
      const back = x.inbound ? (x.returnFrom ? cityT(x.returnFrom.code) : x.cityTransfer) : null;
      const cityTransfer = Math.round(perPerson(x.cityTransfer) + perPerson(back));
      x.cost = tripCost(q.trip, x.price, legs, q.origins, x.hotel?.stayTotal ?? null, {
        cityTransfer,
        // dni wydatków: dni kalendarzowe poza domem (w jedną stronę — bez wydatków)
        spendDays: x.nights != null ? x.nights + 1 : 0,
        priceLevel: x.local?.priceLevel ?? null,
        activeDays: x.onSite?.days ?? null,
        km: x.distanceKm,
      });
    }
  };
  const from = q.dateFrom && q.dateFrom > today ? q.dateFrom : addDays(today, 1);
  const to = q.dateTo ?? '9999-12-31';
  const origins = new Set(q.origins);

  // wszystkie kierunki wylotu z wybranych lotnisk
  const outKeys = [...cal.keys()].filter((k) => origins.has(k.split('-')[0]) && !origins.has(k.split('-')[1]));
  const all: Deal[] = [];
  let candidates = 0;

  for (const outKey of outKeys) {
    const [o, d] = outKey.split('-');
    if (q.dest && d !== q.dest) continue;
    const destAp = airports.get(d);
    if (q.countries?.length && !q.countries.includes(destAp?.countryCode ?? '')) continue;
    if (q.maxFlightMin) {
      const oAp = airports.get(o);
      const km = oAp && destAp ? haversine(oAp, destAp) : null;
      if (km != null && flightMinutes(km) > q.maxFlightMin) continue;
    }
    const outCal = cal.get(outKey)!;
    const baseOut = base.get(outKey);
    if (!baseOut) continue;

    const routeDeals: Deal[] = [];

    if (q.tripType === 'oneway') {
      const prices = [...outCal.values()].map((f) => f.price).sort((a, b) => a - b);
      for (const f of outCal.values()) {
        if (f.date < from || f.date > to) continue;
        if (q.weekendOnly && !isWeekendTrip(f.date, null)) continue;
        candidates++;
        const discount = 1 - f.price / baseOut;
        const pct = percentileIn(prices, f.price);
        routeDeals.push(buildDeal(q, data, o, d, null, f, null, baseOut, discount, pct));
      }
    } else {
      const returnHomes = q.mixAirports ? [...origins] : [o];
      // lotniska powrotu: to samo (zwykły wyjazd) albo sąsiednie miasta (objazdówka)
      const backFroms =
        q.tripType === 'openjaw'
          ? neighbours(data, d, origins)
          : [d];
      const rets = backFroms
        .flatMap((bf) => returnHomes.map((h) => ({ bf, h, cal: cal.get(`${bf}-${h}`), base: base.get(`${bf}-${h}`) })))
        .filter((r): r is { bf: string; h: string; cal: Map<string, Fare>; base: number } => Boolean(r.cal && r.base));
      if (!rets.length) continue;

      const transfer = (h: string) => q.trip?.transfer[h] ?? 0;
      // warunki terminu działają już przy wyborze kombinacji (inaczej najtańszy, ale np. nieweekendowy
      // wariant wypychałby pasujący); typowa cena liczy się ze wszystkich kombinacji
      const restricted = Boolean(q.weekendOnly || q.backFrom || q.backTo || q.maxLeave != null);
      const accept = (f: Fare, back: string) =>
        (!q.weekendOnly || isWeekendTrip(f.date, back)) &&
        (!q.backFrom || back >= q.backFrom) &&
        (!q.backTo || back <= q.backTo) &&
        (q.maxLeave == null || leaveCached(f.date, f.depTime, back) <= q.maxLeave);

      type Pick = { out: Fare; ret: Fare; total: number; baseline: number };
      const better = (p: Pick | null, c: Pick, extra: number, pExtra: number) =>
        !p || (c.total + extra) / c.baseline < (p.total + pExtra) / p.baseline;
      const best: Pick[] = [];
      const bestOk: Pick[] = [];
      for (const f of outCal.values()) {
        let pick: Pick | null = null;
        let pickX = 0;
        let ok: Pick | null = null;
        let okX = 0;
        for (let n = q.minNights; n <= q.maxNights; n++) {
          const back = addDays(f.date, n);
          for (const r of rets) {
            const rf = r.cal.get(back);
            if (!rf) continue;
            const c = { out: f, ret: rf, total: f.price + rf.price, baseline: baseOut + r.base };
            // porównujemy względem typowej ceny (i kosztu dojazdu), by uczciwie wybrać lotnisko powrotu
            const x = transfer(r.h);
            if (better(pick, c, x, pickX)) [pick, pickX] = [c, x];
            if (restricted && accept(f, back) && better(ok, c, x, okX)) [ok, okX] = [c, x];
          }
        }
        if (pick) best.push(pick);
        if (ok) bestOk.push(ok);
      }
      if (best.length < MIN_SAMPLES) continue;
      const totals = best.map((b) => b.total).sort((a, b) => a - b);
      // typowa cena wyjazdu = mediana najlepszych kombinacji na tej trasie (dla zadanej długości pobytu),
      // ale nie wyższa niż suma typowych cen w jedną stronę (uwzględnia historię)
      const typical = Math.min(median(totals), median(best.map((b) => b.baseline)));
      for (const b of restricted ? bestOk : best) {
        if (b.out.date < from || b.out.date > to) continue;
        candidates++;
        const discount = 1 - b.total / typical;
        const pct = percentileIn(totals, b.total);
        routeDeals.push(buildDeal(q, data, o, d, b.ret.dest, b.out, b.ret, typical, discount, pct));
      }
    }

    // tylko atrakcyjne: wyraźny rabat albo absolutnie najtańsze terminy na trasie
    const good = routeDeals
      .filter((x) => x.discount >= q.minDiscount || (x.percentile <= 0.03 && x.discount >= q.minDiscount * 0.6))
      .filter((x) => !q.maxPrice || x.price <= q.maxPrice)
      .filter((x) => !q.budget || x.price <= q.budget)
      .filter((x) => q.minTemp == null || (x.weather != null && x.weather.tmax >= q.minTemp))
      .filter((x) => q.minSea == null || (x.weather?.sea != null && x.weather.sea >= q.minSea))
      .filter((x) => q.minDaylight == null || (x.weather?.dayHours != null && x.weather.dayHours >= q.minDaylight))
      .sort((a, b) => b.score - a.score || a.price - b.price);

    // kilka najlepszych terminów na trasę, rozłożonych w czasie
    const picked: Deal[] = [];
    for (const x of good) {
      if (picked.length >= q.perRoute) break;
      if (!q.allDates && picked.some((p) => Math.abs(diffDays(p.outbound.date, x.outbound.date)) < 6)) continue;
      if (q.budget) {
        // budżet obejmuje wszystko: bez ceny noclegu nie da się go sprawdzić
        enrich(x);
        if (x.stay && x.stay.nights > 0 && x.tripType !== 'openjaw' && !x.hotel) continue;
        if ((x.cost?.total ?? x.price) > q.budget) continue;
      }
      picked.push(x);
    }
    all.push(...picked);
  }

  for (const x of all) enrich(x);

  const sorters: Record<SortKey, (a: Deal, b: Deal) => number> = {
    score: (a, b) => b.score - a.score || a.price - b.price,
    price: (a, b) => a.price - b.price,
    date: (a, b) => a.outbound.date.localeCompare(b.outbound.date) || a.price - b.price,
    discount: (a, b) => b.discount - a.discount,
    // najtańszy wyjazd z noclegiem na osobę; okazje bez cen hoteli na końcu
    package: (a, b) => (a.hotel?.perPerson ?? Infinity) - (b.hotel?.perPerson ?? Infinity) || a.price - b.price,
    // ocena łączna lot + hotel; okazje bez oceny wyjazdu na końcu, wg samego lotu
    combo: (a, b) => (b.hotel?.score ?? -1) - (a.hotel?.score ?? -1) || b.score - a.score,
    // najniższy pełny koszt na osobę (loty + bagaż + dojazd + nocleg); bez noclegu za tymi z noclegiem
    full: (a, b) =>
      Number(a.hotel == null && a.tripType !== 'oneway') - Number(b.hotel == null && b.tripType !== 'oneway') ||
      (a.cost?.total ?? a.price) - (b.cost?.total ?? b.price),
    // najniższy koszt dnia zwiedzania (pełny koszt / dni na miejscu); bez godzin lotów na końcu
    value: (a, b) => (a.cost?.perDay ?? Infinity) - (b.cost?.perDay ?? Infinity) || b.score - a.score,
  };
  all.sort(sorters[q.sort]);
  return { deals: all.slice(0, q.limit), candidates };
}

function buildDeal(
  q: DealQuery,
  data: Dataset,
  o: string,
  d: string,
  backTo: string | null,
  out: Fare,
  ret: Fare | null,
  typical: number,
  discount: number,
  percentile: number,
): Deal {
  const airports = data.airports;
  const price = Math.round((out.price + (ret?.price ?? 0)) * 100) / 100;
  const drop = (f: Fare | null) => (f?.prevPrice && f.prevPrice > f.price ? f.prevPrice - f.price : 0);
  const origin = ref(airports.get(o), o);
  const destination = ref(airports.get(d), d);
  const leg = (f: Fare): Leg => ({
    ...toLeg(f),
    via: f.via
      ? { hub: ref(airports.get(f.via.hub), f.via.hub), layoverMin: f.via.layoverMin, legs: [toLeg(f.via.first), toLeg(f.via.second)] }
      : null,
  });
  const outbound = leg(out);
  const inbound = ret ? leg(ret) : null;

  let bookLink = outbound.link;
  if (ret && out.provider === 'ryanair' && ret.provider === 'ryanair' && backTo === o && ret.origin === d) {
    bookLink = ryanairReturnLink(o, d, out.date, ret.date);
  }
  const stay = inbound ? stayWindow(outbound, inbound) : null;
  const oAp = airports.get(o);
  const dAp = airports.get(d);
  const backFrom = ret && ret.origin !== d ? ret.origin : null;
  const bfAp = backFrom ? airports.get(backFrom) : undefined;

  return {
    id: `${q.tripType}:${o}-${d}${backFrom ? `/${backFrom}` : ''}${backTo ? `-${backTo}` : ''}:${out.date}${ret ? `:${ret.date}` : ''}`,
    tripType: q.tripType,
    origin,
    destination,
    returnTo: backTo ? ref(airports.get(backTo), backTo) : null,
    returnFrom: backFrom ? ref(bfAp, backFrom) : null,
    overlandKm: dAp && bfAp ? haversine(dAp, bfAp) : null,
    outbound,
    inbound,
    nights: ret ? diffDays(out.date, ret.date) : null,
    price,
    typicalPrice: Math.round(typical),
    discount: Math.round(discount * 1000) / 1000,
    percentile: Math.round(percentile * 1000) / 1000,
    score: scoreOf(discount, percentile),
    tier: tierOf(discount),
    priceDrop: Math.round(drop(out) + drop(ret)),
    distanceKm: oAp && dAp ? haversine(oAp, dAp) : null,
    bookLink,
    stay,
    hotelLinks: stay ? hotelSearchLinks(destination.city, destination.countryCode, stay) : [],
    hotel: null, // uzupełniane w findDeals tylko dla wybranych okazji
    // przesiadka z noclegiem: do domu wracamy dopiero lotem z drugiego dnia
    leave: ret ? leaveFor(out.date, out.depTime, ret.via?.second.date ?? ret.date) : null,
    weather: weatherFor(d, out.date, ret?.date ?? null, dAp),
    cost: null,
    onSite: null,
    local: null,
    cityTransfer: null,
  };
}

/** Kalendarz cen trasy w obie strony — do wykresu w szczegółach okazji. */
export function routeCalendar(data: Dataset, o: string, d: string, back?: string, backFrom?: string): RouteCalendar {
  // trasa bez lotu bezpośredniego: kalendarz najtańszych przesiadek
  const src = (k: string) =>
    data.calendars.has(k) || !data.homeAirports?.length
      ? { cal: data.calendars, base: data.baselines }
      : { cal: connectionsFor(data).calendars, base: connectionsFor(data).baselines };
  const side = (k: string) => {
    const { cal, base } = src(k);
    const prices = [...(cal.get(k)?.values() ?? [])]
      .map((f) => ({ date: f.date, price: f.price }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { prices, typical: base.get(k) ?? null };
  };
  return { outbound: side(`${o}-${d}`), inbound: side(`${backFrom ?? d}-${back ?? o}`) };
}

export interface WeekendCell {
  price: number;
  discount: number;
  out: string;
  back: string;
  backTo: string;
}

export interface WeekendGrid {
  /** Piątki kolejnych weekendów (YYYY-MM-DD). */
  weekends: string[];
  rows: { dest: AirportRef; best: number; cells: (WeekendCell | null)[] }[];
}

/**
 * Kalendarz weekendów: dla każdego kierunku i weekendu najtańszy wyjazd
 * z wylotem czw/pt/sob i powrotem nd/pn (1–4 noce). Rabat liczony od sumy typowych cen w jedną stronę.
 */
export function weekendGrid(
  data: Dataset,
  opts: { origins: string[]; mixAirports: boolean; countries?: string[] },
  today: string,
  count = 16,
  maxRows = 40,
): WeekendGrid {
  const { calendars: cal, baselines: base, airports } = data;
  const origins = new Set(opts.origins);
  // najbliższy piątek po dzisiejszym dniu (dzisiejszy weekend pomijamy, jeśli już trwa)
  let fri = addDays(today, 1);
  while (new Date(`${fri}T00:00:00Z`).getUTCDay() !== 5) fri = addDays(fri, 1);
  const weekends = Array.from({ length: count }, (_, i) => addDays(fri, i * 7));

  const byDest = new Map<string, (WeekendCell | null)[]>();
  for (const key of cal.keys()) {
    const [o, d] = key.split('-');
    if (!origins.has(o) || origins.has(d)) continue;
    if (opts.countries?.length && !opts.countries.includes(airports.get(d)?.countryCode ?? '')) continue;
    const outCal = cal.get(key)!;
    const baseOut = base.get(key);
    if (!baseOut) continue;
    const homes = opts.mixAirports ? [...origins] : [o];
    const cells = byDest.get(d) ?? weekends.map(() => null);
    weekends.forEach((f, wi) => {
      for (const outDate of [addDays(f, -1), f, addDays(f, 1)]) {
        const of = outCal.get(outDate);
        if (!of || outDate <= today) continue;
        for (const backDate of [addDays(f, 2), addDays(f, 3)]) {
          for (const h of homes) {
            const rf = cal.get(`${d}-${h}`)?.get(backDate);
            const rb = base.get(`${d}-${h}`);
            if (!rf || !rb) continue;
            const price = Math.round(of.price + rf.price);
            const cur = cells[wi];
            if (!cur || price < cur.price) {
              cells[wi] = { price, discount: Math.round((1 - price / (baseOut + rb)) * 1000) / 1000, out: outDate, back: backDate, backTo: h };
            }
          }
        }
      }
    });
    byDest.set(d, cells);
  }
  const rows = [...byDest.entries()]
    .map(([d, cells]) => ({
      dest: ref(airports.get(d), d),
      best: Math.min(...cells.map((c) => c?.price ?? Infinity)),
      cells,
    }))
    .filter((r) => Number.isFinite(r.best))
    .sort((a, b) => a.best - b.best)
    .slice(0, maxRows);
  return { weekends, rows };
}
