/**
 * Prognoza ceny lotu („spadnie czy wzrośnie?”) nauczona na naszej własnej historii zmian cen (fare_history).
 *
 * Dla każdego lotu (trasa + dzień wylotu) i każdego dnia obserwacji s znamy cenę na koniec dnia s. Patrzymy, co działo się
 * z tą ceną przez kolejne H dni (3, 7, 14): czy w którymś momencie była tańsza o co najmniej 5% (można było kupić taniej)
 * i czy na końcu okna była droższa o co najmniej 5%. Obserwacje grupujemy według dni do wylotu (jak w krzywej cen) i ceny
 * względem typowej ceny trasy (mediana obecnych cen). Wynik to tabela częstości — bez zgadywania, z liczbą obserwacji,
 * żeby strona mogła pokazać prognozę tylko tam, gdzie danych jest dość.
 *
 * Przybliżenie: lot, który zniknął z oferty (wyprzedany), zostaje w danych z ostatnią znaną ceną.
 */
import { db } from './db.ts';
import { addDays, diffDays } from '../../shared/dates.ts';
import { FORECAST_HORIZONS, FORECAST_MIN_DAYS, FORECAST_MIN_N, leadBucket, LEAD_BUCKETS, ratioBucket, RATIO_EDGES, type ForecastCell, type HistoryFile } from '../../shared/route-history.ts';

/** Ile dni obserwacji wstecz bierzemy do nauki (starsze ceny mówią mniej o obecnym rynku). */
const TRAIN_DAYS = 90;
/** Próg zmiany ceny uznawanej za spadek / wzrost. */
const STEP = 0.05;

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Typowa cena każdej trasy: mediana cen lotów w obecnym kalendarzu (bez przeszłych lotów i biletów z przesiadką). */
function routeBaselines(today: string) {
  const rows = db
    .prepare("SELECT origin, dest, price FROM fares WHERE date > ? AND provider != 'tp-conn'")
    .all(today) as { origin: string; dest: string; price: number }[];
  const by = new Map<string, number[]>();
  for (const r of rows) {
    const k = `${r.origin}-${r.dest}`;
    const a = by.get(k);
    if (a) a.push(r.price);
    else by.set(k, [r.price]);
  }
  const out = new Map<string, number>();
  for (const [k, xs] of by) if (xs.length >= 5) out.set(k, median(xs));
  return out;
}

/** Zmiany ceny zliczamy w przedziałach co 1 punkt procentowy (−60% … +60%), żeby nie trzymać milionów liczb w pamięci. */
const HB = 60;
interface Acc {
  n: number;
  down: number;
  up: number;
  hist: Uint32Array;
  routes: Set<string>;
}
const acc = (): Acc => ({ n: 0, down: 0, up: 0, hist: new Uint32Array(2 * HB + 1), routes: new Set() });

const histMedian = (a: Acc) => {
  let c = 0;
  for (let i = 0; i < a.hist.length; i++) {
    c += a.hist[i];
    if (c * 2 >= a.n) return (i - HB) / 100;
  }
  return 0;
};

const cell = (a: Acc): ForecastCell | null =>
  a.n >= FORECAST_MIN_N && a.routes.size >= 5
    ? [a.n, Math.round((a.down / a.n) * 100) / 100, Math.round((a.up / a.n) * 100) / 100, histMedian(a)]
    : null;

export function trainForecast(today: string, origins: string[]): HistoryFile['forecast'] | undefined {
  const base = routeBaselines(today);
  const from = addDays(today, -TRAIN_DAYS);
  type Row = { origin: string; dest: string; date: string; price: number; day: string };
  // czytamy trasa po trasie (indeks origin, dest, observed_at): szybciej niż jeden wielki kursor, a pamięć ograniczona do jednej trasy
  const routes = db
    .prepare("SELECT DISTINCT provider, origin, dest FROM fare_history WHERE provider != 'tp-conn' AND observed_at >= ?")
    .all(from) as { provider: string; origin: string; dest: string }[];
  const perRoute = db.prepare(
    'SELECT origin, dest, date, price, substr(observed_at, 1, 10) AS day FROM fare_history WHERE origin = ? AND dest = ? AND provider = ? AND observed_at >= ? ORDER BY date, observed_at',
  );
  let first = today;

  const L = LEAD_BUCKETS.length;
  const R = RATIO_EDGES.length + 1;
  const grid = FORECAST_HORIZONS.map(() => Array.from({ length: L * R }, acc));
  const byLead = FORECAST_HORIZONS.map(() => Array.from({ length: L }, acc));
  /** Różne dni obserwacji, od których minęło pełne okno — przy kilku dniach wynik zależy od przypadku. */
  const obsDays = FORECAST_HORIZONS.map(() => new Set<number>());

  // wszystkie obserwacje jednego lotu (dostawca + trasa + dzień wylotu), po kolei w czasie
  const flight = (rows: Row[]) => {
    const { origin, dest, date } = rows[0];
    const key = `${origin}-${dest}`;
    const b = base.get(key);
    if (b) {
      // cena na koniec każdego dnia od pierwszej obserwacji do dziś (lub do dnia przed wylotem)
      const start = rows[0].day;
      const end = date <= today ? addDays(date, -1) : today;
      const days = diffDays(start, end) + 1;
      if (days > 1) {
        const series = new Float64Array(days);
        let k = 0;
        let cur = rows[0].price;
        for (let d = 0; d < days; d++) {
          const day = addDays(start, d);
          while (k < rows.length && rows[k].day <= day) cur = rows[k++].price;
          series[d] = cur;
        }
        const lead0 = diffDays(start, date);
        const day0 = diffDays(from, start);
        for (let h = 0; h < FORECAST_HORIZONS.length; h++) {
          const H = FORECAST_HORIZONS[h];
          for (let s = 0; s + H < days; s++) {
            const p = series[s];
            const lead = lead0 - s;
            obsDays[h].add(day0 + s);
            if (lead <= H) break; // okno musi się skończyć przed wylotem
            let min = Infinity;
            for (let t = s + 1; t <= s + H; t++) if (series[t] < min) min = series[t];
            const endP = series[s + H];
            const lb = leadBucket(lead);
            const rb = ratioBucket(p / b);
            for (const a of [grid[h][lb * R + rb], byLead[h][lb]]) {
              a.n++;
              if (min <= p * (1 - STEP)) a.down++;
              if (endP >= p * (1 + STEP)) a.up++;
              a.hist[Math.max(0, Math.min(2 * HB, Math.round((endP / p - 1) * 100) + HB))]++;
              a.routes.add(key);
            }
          }
        }
      }
    }
  };

  let total = 0;
  for (const rt of routes) {
    if (!base.has(`${rt.origin}-${rt.dest}`)) continue;
    const rows = perRoute.all(rt.origin, rt.dest, rt.provider, from) as Row[];
    total += rows.length;
    let g = 0;
    for (let k = 1; k <= rows.length; k++) {
      if (k === rows.length || rows[k].date !== rows[g].date) {
        const grp = rows.slice(g, k);
        if (grp[0].day < first) first = grp[0].day;
        flight(grp);
        g = k;
      }
    }
  }
  if (!total) return undefined;

  const cells: Record<string, (ForecastCell | null)[]> = {};
  const leads: Record<string, (ForecastCell | null)[]> = {};
  const obs: Record<string, number> = {};
  let any = false;
  FORECAST_HORIZONS.forEach((H, h) => {
    obs[H] = obsDays[h].size;
    if (obs[H] < FORECAST_MIN_DAYS) return;
    cells[H] = grid[h].map(cell);
    leads[H] = byLead[h].map(cell);
    if (leads[H].some(Boolean)) any = true;
  });
  console.log(`  prognoza: dni obserwacji z pełnym oknem ${FORECAST_HORIZONS.map((H) => `${H} d → ${obs[H]}`).join(', ')}`);
  if (!any) return undefined;
  const ours: Record<string, number> = {};
  for (const [k, v] of base) {
    const [o, d] = k.split('-');
    if (origins.includes(o) || origins.includes(d)) ours[k] = Math.round(v);
  }
  return { since: first, days: obs, cells, leads, base: ours };
}
