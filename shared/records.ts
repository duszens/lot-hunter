/**
 * Rekordy cen z historii tras (data/history.json): w które dni najtańszy lot na trasie był najniższy od początku
 * naszych pomiarów, największe spadki w tydzień i najtańsze trasy w całej historii.
 * Ceny w historii to najtańszy lot w jedną stronę na trasie (dowolny termin) w danym dniu obserwacji.
 */
import { addDays } from './dates.ts';
import type { HistoryFile } from './route-history.ts';

export interface PriceRecord {
  /** "KTW-AGP" */
  key: string;
  /** Dzień, w którym padł rekord. */
  day: string;
  price: number;
  /** Poprzednie minimum (przed tym dniem). */
  prevMin: number;
  /** Od ilu dni obserwujemy trasę (do dnia rekordu). */
  span: number;
  /** Rekord nadal aktualny (nikt go nie pobił, cena się utrzymuje). */
  current: boolean;
}

export interface WeekDrop {
  key: string;
  now: number;
  before: number;
  change: number;
}

/** Minimalna liczba wcześniejszych dni z ceną, żeby „rekord” coś znaczył. */
export const RECORD_MIN_DAYS = 5;
/** Minimalny spadek względem poprzedniego minimum (unika rekordów o złotówkę). */
export const RECORD_MIN_DROP = 0.05;

/** Nowe rekordy w ostatnich `days` dniach (najnowsze i największe spadki pierwsze). */
export function recentRecords(h: HistoryFile, days = 7): PriceRecord[] {
  const out: PriceRecord[] = [];
  for (const [key, arr] of Object.entries(h.routes)) {
    const last = arr.length - 1;
    let min = Infinity;
    let seen = 0;
    let firstIdx = -1;
    let best: PriceRecord | null = null;
    for (let i = 0; i <= last; i++) {
      const p = arr[i];
      if (p == null) continue;
      if (firstIdx < 0) firstIdx = i;
      if (seen >= RECORD_MIN_DAYS && p <= min * (1 - RECORD_MIN_DROP) && i > last - days) {
        best = { key, day: addDays(h.start, i), price: p, prevMin: min, span: i - firstIdx + 1, current: false };
      }
      if (p < min) min = p;
      seen++;
    }
    if (!best) continue;
    const today = arr[last];
    best.current = today != null && today <= best.price && min === best.price;
    out.push(best);
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || a.price / a.prevMin - b.price / b.prevMin);
}

/** Zmiana ceny w ostatnich 7 dniach (najtańszy lot dziś względem 7 dni temu; brak danych = pomijamy). */
export function weekDrops(h: HistoryFile, limit = 20): WeekDrop[] {
  const out: WeekDrop[] = [];
  for (const [key, arr] of Object.entries(h.routes)) {
    const now = arr[arr.length - 1];
    const before = arr[arr.length - 8] ?? arr[arr.length - 7] ?? null;
    if (now == null || before == null) continue;
    const change = now / before - 1;
    if (change <= -0.1) out.push({ key, now, before, change });
  }
  return out.sort((a, b) => a.change - b.change).slice(0, limit);
}

/** Najtańsze ceny w całej historii (po jednej na trasę). */
export function allTimeLows(h: HistoryFile, origins: string[], limit = 25) {
  const out: { key: string; price: number; day: string; now: number | null }[] = [];
  for (const [key, arr] of Object.entries(h.routes)) {
    if (!origins.includes(key.slice(0, 3))) continue;
    let best = -1;
    arr.forEach((p, i) => {
      if (p != null && (best < 0 || p < arr[best]!)) best = i;
    });
    if (best >= 0) out.push({ key, price: arr[best]!, day: addDays(h.start, best), now: arr[arr.length - 1] });
  }
  return out.sort((a, b) => a.price - b.price).slice(0, limit);
}

/** Liczba dni historii (do opisów „najniżej od N dni”). */
export const historyDays = (h: HistoryFile) => Math.max(0, ...Object.values(h.routes).map((a) => a.length));
