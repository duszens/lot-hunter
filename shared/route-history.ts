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
