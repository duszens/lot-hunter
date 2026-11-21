/**
 * Najlepszy miesiąc na kierunek: pogoda (temperatura w dzień, dni z deszczem, słońce), woda w morzu
 * i długość dnia w każdym miesiącu, z oceną 0–100 i krótkim podsumowaniem („najlepiej: maj–czerwiec, wrzesień”).
 * Ocena premiuje 20–28°C w dzień, mało deszczu i dużo słońca; nad morzem także ciepłą wodę.
 */
import { CLIMATE } from './climate.ts';
import { SEA } from './sea.ts';
import { sunDay } from './sun.ts';

export interface MonthInfo {
  month: number; // 0–11
  tmax: number;
  rainDays: number;
  sunHours: number;
  sea: number | null;
  dayHours: number | null;
  score: number;
  best: boolean;
}

export const MONTH_NAMES = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** Wygoda temperatury: 1 przy 21–27°C, maleje w obie strony (upał męczy mniej niż zimno). */
const comfort = (t: number) => (t >= 21 && t <= 27 ? 1 : t < 21 ? Math.max(0, 1 - (21 - t) / 14) : Math.max(0, 1 - (t - 27) / 10));

export function monthsFor(code: string, lat?: number | null, lon?: number | null): MonthInfo[] | null {
  const c = CLIMATE[code];
  if (!c) return null;
  const sea = SEA[code] ?? null;
  const year = new Date().getUTCFullYear();
  const rows = c.map(([tmax, rainDays, sunHours], month) => {
    const s = sea?.[month] ?? null;
    const dayHours = lat != null && lon != null ? sunDay(lat, lon, `${year}-${String(month + 1).padStart(2, '0')}-15`).hours : null;
    const base = 0.55 * comfort(tmax) + 0.25 * Math.max(0, 1 - rainDays / 18) + 0.2 * Math.min(1, sunHours / 11);
    const swim = s == null ? null : Math.max(0, Math.min(1, (s - 17) / 7));
    const score = Math.round(100 * (swim == null ? base : 0.8 * base + 0.2 * swim));
    return { month, tmax, rainDays, sunHours, sea: s, dayHours, score, best: false };
  });
  const top = Math.max(...rows.map((r) => r.score));
  for (const r of rows) r.best = r.score >= top - 10;
  return rows;
}

/** Miesiące jako zakresy: [4,5,8] → „maj–cze, wrz”. */
export function monthRanges(months: number[], long = false): string {
  const names = long ? MONTH_NAMES : SHORT;
  const set = new Set(months);
  if (set.size === 12) return 'cały rok';
  const out: string[] = [];
  // początek zakresu: miesiąc w zbiorze, którego poprzednik (cyklicznie) nie jest w zbiorze
  for (let m = 0; m < 12; m++) {
    if (!set.has(m) || set.has((m + 11) % 12)) continue;
    let e = m;
    while (set.has((e + 1) % 12) && (e + 1) % 12 !== m) e = (e + 1) % 12;
    out.push(e === m ? names[m] : `${names[m]}–${names[e]}`);
  }
  return out.join(', ');
}

/** Jedno zdanie: kiedy jechać. */
export function bestSummary(rows: MonthInfo[]): string {
  const best = rows.filter((r) => r.best);
  const warm = best.reduce((a, r) => a + r.tmax, 0) / best.length;
  const seaOk = best.some((r) => r.sea != null && r.sea >= 21);
  return `Najlepiej: ${monthRanges(best.map((r) => r.month), true)} (ok. ${Math.round(warm)}°C w dzień${seaOk ? ', ciepłe morze' : ''}).`;
}
