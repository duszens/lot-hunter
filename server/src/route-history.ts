/**
 * Historia ceny trasy: najtańszy dostępny lot w jedną stronę na trasie (dowolny termin w horyzoncie skanu),
 * zapisywany raz dziennie. Strona pokazuje z tego wykres „jak zmieniała się cena” i ocenę „najniżej od X dni”.
 *
 * Przy pierwszym uruchomieniu odtwarzamy wstecz ostatnie dni z historii zmian cen (fare_history):
 * dla każdego dnia bierzemy ostatnią znaną cenę każdego terminu i minimum z terminów późniejszych niż ten dzień.
 * To przybliżenie — lot wyprzedany po drodze nie znika z odtworzonej historii — dlatego odtwarzamy tylko brakujące dni.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db } from './db.ts';
import { addDays, diffDays } from '../../shared/dates.ts';
import { LEAD_BUCKETS, leadBucket } from '../../shared/route-history.ts';
import type { Dataset } from '../../shared/engine.ts';
import type { HistoryFile } from '../../shared/route-history.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS route_daily (
    origin TEXT NOT NULL,
    dest TEXT NOT NULL,
    day TEXT NOT NULL,
    min_price REAL NOT NULL,
    PRIMARY KEY (origin, dest, day)
  );
`);

/** Ile dni historii trafia do pliku strony. */
export const HISTORY_DAYS = 120;

const keepRoute = (o: string, d: string, origins: string[]) => origins.includes(o) || origins.includes(d);

/** Dzisiejsze minimum każdej trasy z/do naszych lotnisk (bez biletów z przesiadką). */
export function recordToday(today: string, origins: string[]) {
  const rows = db
    .prepare("SELECT origin, dest, MIN(price) AS p FROM fares WHERE date > ? AND provider != 'tp-conn' GROUP BY origin, dest")
    .all(today) as { origin: string; dest: string; p: number }[];
  const up = db.prepare(
    'INSERT INTO route_daily (origin, dest, day, min_price) VALUES (?, ?, ?, ?) ON CONFLICT(origin, dest, day) DO UPDATE SET min_price = MIN(min_price, excluded.min_price)',
  );
  db.exec('BEGIN');
  try {
    for (const r of rows) if (keepRoute(r.origin, r.dest, origins)) up.run(r.origin, r.dest, today, r.p);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Odtwarza z historii zmian cen dni, których brakuje w route_daily (tylko przed dniem dzisiejszym). */
export function backfill(today: string, origins: string[]) {
  const first = (db.prepare('SELECT MIN(day) AS d FROM route_daily').get() as { d: string | null }).d;
  const histStart = (db.prepare('SELECT MIN(observed_at) AS t FROM fare_history').get() as { t: string | null }).t;
  if (!histStart) return 0;
  const from = histStart.slice(0, 10) > addDays(today, -HISTORY_DAYS) ? histStart.slice(0, 10) : addDays(today, -HISTORY_DAYS);
  const until = first && first < today ? first : today; // dni od `until` mamy już zapisane
  if (from >= until) return 0;
  const rows = db
    .prepare("SELECT origin, dest, date, price, observed_at FROM fare_history WHERE provider != 'tp-conn' ORDER BY origin, dest, observed_at")
    .all() as { origin: string; dest: string; date: string; price: number; observed_at: string }[];
  const ins = db.prepare('INSERT OR IGNORE INTO route_daily (origin, dest, day, min_price) VALUES (?, ?, ?, ?)');
  let n = 0;
  db.exec('BEGIN');
  try {
    let i = 0;
    while (i < rows.length) {
      const { origin, dest } = rows[i];
      let j = i;
      while (j < rows.length && rows[j].origin === origin && rows[j].dest === dest) j++;
      if (keepRoute(origin, dest, origins)) {
        const state = new Map<string, number>();
        let k = i;
        for (let day = from; day < until; day = addDays(day, 1)) {
          // stan na koniec dnia: wszystkie obserwacje do tego dnia włącznie
          while (k < j && rows[k].observed_at.slice(0, 10) <= day) {
            state.set(rows[k].date, rows[k].price);
            k++;
          }
          let min = Infinity;
          for (const [date, p] of state) if (date > day && p < min) min = p;
          if (Number.isFinite(min)) {
            ins.run(origin, dest, day, min);
            n++;
          }
        }
      }
      i = j;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return n;
}

const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Krzywa „cena a czas do wylotu” z bieżącego kalendarza: mediana ceny względem typowej w przedziałach dni. */
export function leadCurve(data: Dataset, today: string, origins: string[]) {
  const all: number[][] = LEAD_BUCKETS.map(() => []);
  const routes: Record<string, (number | null)[]> = {};
  for (const [key, days] of data.calendars) {
    const [o, d] = key.split('-');
    if (!origins.includes(o) && !origins.includes(d)) continue;
    const base = data.baselines.get(key);
    if (!base) continue;
    const per: number[][] = LEAD_BUCKETS.map(() => []);
    for (const f of days.values()) {
      const b = leadBucket(diffDays(today, f.date));
      per[b].push(f.price / base);
      all[b].push(f.price / base);
    }
    routes[key] = per.map((xs) => (xs.length >= 3 ? Math.round(med(xs) * 100) / 100 : null));
  }
  return { global: all.map((xs) => (xs.length >= 20 ? Math.round(med(xs) * 100) / 100 : null)), routes };
}

/** Zmiana najtańszej ceny trasy w ostatnich 7 dniach (do raportu tygodniowego). */
export function weeklyChanges(today: string, origins: string[]) {
  const from = addDays(today, -7);
  const rows = db
    .prepare('SELECT origin, dest, day, min_price FROM route_daily WHERE day >= ? ORDER BY day')
    .all(from) as { origin: string; dest: string; day: string; min_price: number }[];
  const by = new Map<string, { first: number; firstDay: string; last: number }>();
  for (const r of rows) {
    if (!origins.includes(r.origin)) continue;
    const k = `${r.origin}-${r.dest}`;
    const cur = by.get(k);
    if (!cur) by.set(k, { first: r.min_price, firstDay: r.day, last: r.min_price });
    else cur.last = r.min_price;
  }
  return [...by.entries()].map(([key, v]) => ({ key, from: v.first, fromDay: v.firstDay, now: v.last, change: v.last / v.first - 1 }));
}

/** Plik data/history.json: dla każdej trasy ceny dzień po dniu od `start` (null = brak danych). */
export function writeHistory(outDir: string, today: string, origins: string[], lead?: HistoryFile['lead'], forecast?: HistoryFile['forecast']) {
  db.prepare('DELETE FROM route_daily WHERE day < ?').run(addDays(today, -400));
  const start = addDays(today, -(HISTORY_DAYS - 1));
  const rows = db
    .prepare('SELECT origin, dest, day, min_price FROM route_daily WHERE day >= ? ORDER BY origin, dest, day')
    .all(start) as { origin: string; dest: string; day: string; min_price: number }[];
  const routes: HistoryFile['routes'] = {};
  let firstDay = today;
  for (const r of rows) {
    if (!keepRoute(r.origin, r.dest, origins)) continue;
    const key = `${r.origin}-${r.dest}`;
    const arr = (routes[key] ??= Array(HISTORY_DAYS).fill(null));
    arr[diffDays(start, r.day)] = Math.round(r.min_price);
    if (r.day < firstDay) firstDay = r.day;
  }
  // przycinamy dni bez danych na początku (krótka historia = mniejszy plik)
  const skip = Math.max(0, diffDays(start, firstDay));
  for (const k of Object.keys(routes)) {
    const a = routes[k].slice(skip);
    // trasa z jedną obserwacją nic nie mówi o zmianach
    if (a.filter((x) => x != null).length < 2) delete routes[k];
    else routes[k] = a;
  }
  const file: HistoryFile = { version: 1, start: addDays(start, skip), routes, ...(lead ? { lead } : {}), ...(forecast ? { forecast } : {}) };
  mkdirSync(outDir, { recursive: true });
  const json = JSON.stringify(file);
  writeFileSync(resolve(outDir, 'history.json'), json);
  return { routes: Object.keys(routes).length, days: HISTORY_DAYS - skip, bytes: json.length };
}
