/**
 * Historia ceny trasy (data/history.json): najtańszy lot w jedną stronę na trasie w kolejnych dniach obserwacji.
 */
import { addDays } from './dates.ts';

export interface HistoryFile {
  version: 1;
  /** Pierwszy dzień serii (YYYY-MM-DD). */
  start: string;
  /** "KTW-AGP" → cena (zł) w kolejnych dniach od `start`, null = brak obserwacji. */
  routes: Record<string, (number | null)[]>;
  /**
   * Cena a czas do wylotu: mediana (cena / typowa cena trasy) dla lotów za 0–6, 7–13, 14–27, 28–55, 56–89 i 90+ dni,
   * z bieżącego kalendarza (wszystkie trasy i każda osobno; null = za mało lotów).
   */
  lead?: { global: (number | null)[]; routes: Record<string, (number | null)[]> };
  /** Prognoza z historii zmian cen (server/src/forecast.ts). */
  forecast?: {
    /** Pierwszy dzień obserwacji użytych do nauki. */
    since: string;
    /** Horyzont → liczba różnych dni obserwacji, na których oparto prognozę. */
    days: Record<string, number>;
    /** Horyzont (dni) → komórki [przedział dni do wylotu × przedział ceny względem typowej] (indeks lead * 5 + ratio). */
    cells: Record<string, (ForecastCell | null)[]>;
    /** Horyzont → przedział dni do wylotu (bez podziału na cenę) — gdy komórka ma za mało obserwacji. */
    leads: Record<string, (ForecastCell | null)[]>;
    /** Typowa cena lotu w jedną stronę na trasie "KTW-AGP" (mediana obecnego kalendarza). */
    base: Record<string, number>;
  };
}

/** [liczba obserwacji, odsetek „było taniej o 5%+”, odsetek „na końcu droższy o 5%+”, mediana zmiany ceny na końcu okna]. */
export type ForecastCell = [number, number, number, number];

/** Horyzonty prognozy (dni). */
export const FORECAST_HORIZONS = [3, 7, 14];
/** Minimalna liczba obserwacji w komórce. */
export const FORECAST_MIN_N = 150;
/** Minimalna liczba różnych dni obserwacji (przy 1–2 dniach wynik zależy od przypadku). */
export const FORECAST_MIN_DAYS = 5;
/** Granice przedziałów „cena / typowa cena trasy”. */
export const RATIO_EDGES = [0.75, 0.9, 1.1, 1.3];
export const ratioBucket = (r: number) => {
  let i = 0;
  while (i < RATIO_EDGES.length && r >= RATIO_EDGES[i]) i++;
  return i;
};

/** Granice przedziałów „dni do wylotu”. */
export const LEAD_BUCKETS = [0, 7, 14, 28, 56, 90];
export const LEAD_LABELS = ['do tygodnia', '1–2 tyg.', '2–4 tyg.', '1–2 mies.', '2–3 mies.', 'ponad 3 mies.'];
export const leadBucket = (days: number) => {
  let i = LEAD_BUCKETS.length - 1;
  while (i > 0 && days < LEAD_BUCKETS[i]) i--;
  return i;
};

export interface LeadAdvice {
  ratios: (number | null)[];
  bucket: number;
  /** Ile drożej (względnie) są zwykle loty bliżej wylotu niż w przedziale tego lotu; null = brak danych. */
  nearerRise: number | null;
  text: string;
  tone: 'buy' | 'wait' | 'info';
}

/** Porada z krzywej „cena a czas do wylotu” dla lotu za `days` dni. */
export function leadAdvice(file: HistoryFile | null, key: string, days: number): LeadAdvice | null {
  const ratios = file?.lead?.routes[key] ?? file?.lead?.global;
  if (!ratios) return null;
  const own = Boolean(file?.lead?.routes[key]);
  const bucket = leadBucket(days);
  const here = ratios[bucket];
  const nearer = ratios.slice(0, bucket).filter((x): x is number => x != null);
  const later = nearer.length ? Math.max(...nearer) : null;
  const nearerRise = here != null && later != null ? later / here - 1 : null;
  const where = own ? 'na tej trasie' : 'na trasach z Katowic i Krakowa';
  let text: string;
  let tone: LeadAdvice['tone'] = 'info';
  if (bucket === 0) text = `Wylot za mniej niż tydzień — ${where} to zwykle ostatnia chwila na rozsądną cenę.`;
  else if (nearerRise != null && nearerRise >= 0.15) {
    tone = 'buy';
    text = `Bliżej wylotu ${where} ceny zwykle rosną: loty na najbliższe tygodnie kosztują o ok. ${Math.round(nearerRise * 100)}% więcej niż loty z takim wyprzedzeniem jak ten. Nie warto długo czekać.`;
  } else if (nearerRise != null && nearerRise <= -0.1) {
    tone = 'wait';
    text = `${where[0].toUpperCase()}${where.slice(1)} loty na najbliższe tygodnie bywają tańsze (ok. ${Math.round(-nearerRise * 100)}%) — przy elastycznych planach można poczekać i obserwować cenę.`;
  } else text = `${where[0].toUpperCase()}${where.slice(1)} ceny w miarę zbliżania się wylotu zmieniają się niewiele.`;
  return { ratios, bucket, nearerRise, text, tone };
}

export interface RouteTrend {
  points: { day: string; price: number }[];
  now: number;
  min: number;
  minDay: string;
  max: number;
  avg: number;
  /** Od ilu dni (wstecz) dzisiejsza cena jest najniższa; null = nie jest najniższa. */
  lowestForDays: number | null;
  /** Dzisiejsza cena jest najniższa w całej znanej historii trasy. */
  allTimeLow: boolean;
}

/** Podsumowanie serii trasy: obecna, najniższa, średnia i „najniżej od X dni”. */
export function routeTrend(file: HistoryFile | null, key: string): RouteTrend | null {
  const s = file?.routes[key];
  if (!file || !s) return null;
  const points = s.flatMap((p, i) => (p == null ? [] : [{ day: addDays(file.start, i), price: p }]));
  if (points.length < 2) return null;
  const now = points[points.length - 1].price;
  let min = points[0];
  let max = points[0].price;
  for (const p of points) {
    if (p.price < min.price) min = p;
    if (p.price > max) max = p.price;
  }
  // ile dni wstecz cena nie była niższa niż dzisiejsza (do ostatniej niższej obserwacji albo początku historii)
  const last = points[points.length - 1].day;
  let k = points.length - 2;
  while (k >= 0 && points[k].price >= now) k--;
  const days = Math.round((Date.parse(last) - Date.parse(k >= 0 ? points[k].day : points[0].day)) / 864e5);
  const avg = Math.round(points.reduce((a, p) => a + p.price, 0) / points.length);
  return { points, now, min: min.price, minDay: min.day, max, avg, lowestForDays: days >= 1 ? days : null, allTimeLow: k < 0 };
}

export interface PriceForecast {
  /** Horyzont prognozy w dniach. */
  horizon: number;
  /** Szansa, że w tym czasie da się kupić taniej (o 5%+). */
  pDown: number;
  /** Szansa, że na końcu okna cena będzie wyższa (o 5%+). */
  pUp: number;
  /** Typowa zmiana ceny (mediana, ułamek). */
  change: number;
  /** Na ilu obserwacjach oparta prognoza. */
  n: number;
  verdict: 'buy' | 'wait' | 'hold';
  text: string;
}

/**
 * Prognoza dla wyjazdu z lotów `legs` (każdy: trasa, dzień wylotu, cena). Wylot za `days` dni.
 * Dla każdego lotu bierzemy najdłuższy horyzont z dość dużą liczbą obserwacji (najpierw komórka z ceną względem typowej,
 * potem sam przedział dni do wylotu); wyniki lotów łączymy średnią ważoną ceną.
 */
export function priceForecast(file: HistoryFile | null, legs: { key: string; date: string; price: number }[], today: string): PriceForecast | null {
  const f = file?.forecast;
  if (!f || !legs.length) return null;
  const R = RATIO_EDGES.length + 1;
  const toDep = Math.min(...legs.map((l) => diffDaysUTC(today, l.date)));
  for (const H of [...FORECAST_HORIZONS].reverse()) {
    if (toDep <= H) continue; // prognoza na okno dłuższe niż czas do wylotu nie ma sensu
    const picks: { c: ForecastCell; w: number }[] = [];
    for (const l of legs) {
      const lb = leadBucket(diffDaysUTC(today, l.date));
      const b = f.base[l.key];
      const c = (b ? f.cells[H]?.[lb * R + ratioBucket(l.price / b)] : null) ?? f.leads[H]?.[lb];
      if (!c) break;
      picks.push({ c, w: l.price });
    }
    if (picks.length !== legs.length) continue;
    const W = picks.reduce((a, p) => a + p.w, 0) || 1;
    const avg = (i: 1 | 2 | 3) => picks.reduce((a, p) => a + p.c[i] * p.w, 0) / W;
    const pDown = avg(1);
    const pUp = avg(2);
    const change = avg(3);
    const n = Math.min(...picks.map((p) => p.c[0]));
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const within = H === 3 ? '3 dni' : H === 7 ? 'tygodnia' : '2 tygodni'; // „w ciągu …”
    let verdict: PriceForecast['verdict'];
    let text: string;
    if (pUp >= 0.35 && pUp >= pDown + 0.1) {
      verdict = 'buy';
      text = `Kupuj: podobne loty w ciągu ${within} częściej drożały (${pct(pUp)}) niż taniały (${pct(pDown)}).`;
    } else if (pDown >= 0.35 && pDown >= pUp + 0.1) {
      verdict = 'wait';
      text = `Można poczekać: w ${pct(pDown)} podobnych przypadków w ciągu ${within} dało się kupić taniej o 5% lub więcej (drożały w ${pct(pUp)}).`;
    } else {
      verdict = 'hold';
      text = `Bez wyraźnego kierunku: w ciągu ${within} podobne loty taniały w ${pct(pDown)}, drożały w ${pct(pUp)} przypadków.`;
    }
    return { horizon: H, pDown, pUp, change, n, verdict, text };
  }
  return null;
}

const diffDaysUTC = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
