/**
 * Okazje na serwerze: wczytuje dane z SQLite i przekazuje je do wspólnego silnika (shared/engine.ts).
 */
import { db, getAirports } from './db.ts';
import { config } from './config.ts';
import { todayPL } from './dates.ts';
import * as engine from '../../shared/engine.ts';
import type { Dataset, DealQuery, Fare } from '../../shared/engine.ts';
import { loadHotelData } from './hotels/xotelo.ts';

export type { Deal, DealQuery, Leg } from '../../shared/engine.ts';

interface FareRow {
  provider: string;
  origin: string;
  dest: string;
  date: string;
  dep_time: string | null;
  arr_time: string | null;
  price: number;
  prev_price: number | null;
  carrier: string | null;
  deeplink: string | null;
}

/** Wszystkie przyszłe ceny, typowe ceny tras i lotniska. */
export function loadDataset(today = todayPL()): Dataset {
  const rows = db
    .prepare(
      'SELECT provider, origin, dest, date, dep_time, arr_time, price, prev_price, carrier, deeplink FROM fares WHERE date > ?',
    )
    .all(today) as unknown as FareRow[];
  // historia cen każdego lotu: najniższa widziana cena i pierwsza obserwacja
  const hist = new Map(
    (
      db
        .prepare(
          'SELECT provider, origin, dest, date, MIN(price) AS min_seen, MIN(observed_at) AS first_seen FROM fare_history WHERE date > ? GROUP BY provider, origin, dest, date',
        )
        .all(today) as { provider: string; origin: string; dest: string; date: string; min_seen: number; first_seen: string }[]
    ).map((h) => [`${h.provider}|${h.origin}|${h.dest}|${h.date}`, h]),
  );
  const fares: Fare[] = rows.map((r) => ({
    provider: r.provider,
    origin: r.origin,
    dest: r.dest,
    date: r.date,
    depTime: r.dep_time,
    arrTime: r.arr_time,
    price: r.price,
    prevPrice: r.prev_price,
    carrier: r.carrier,
    link: r.deeplink,
    minSeen: hist.get(`${r.provider}|${r.origin}|${r.dest}|${r.date}`)?.min_seen ?? null,
    firstSeen: hist.get(`${r.provider}|${r.origin}|${r.dest}|${r.date}`)?.first_seen.slice(0, 10) ?? null,
  }));
  const calendars = engine.buildCalendars(fares, today);
  const since = new Date(Date.now() - 120 * 864e5).toISOString();
  const history = db
    .prepare('SELECT origin, dest, price FROM fare_history WHERE observed_at >= ?')
    .all(since) as { origin: string; dest: string; price: number }[];
  return {
    airports: getAirports(),
    calendars,
    baselines: engine.computeBaselines(calendars, history),
    hotels: loadHotelData(today),
    homeAirports: config.origins,
  };
}

export function findDeals(q: DealQuery, fx?: Dataset['fx']) {
  const today = todayPL();
  return engine.findDeals({ ...loadDataset(today), fx }, q, today);
}

export function routeCalendar(o: string, d: string, back?: string, backFrom?: string) {
  return engine.routeCalendar(loadDataset(), o, d, back, backFrom);
}
