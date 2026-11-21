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
}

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
