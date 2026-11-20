import { AIRPORT_FIX } from '../../shared/airport-transfers.ts';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config, HOME_AIRPORTS } from './config.ts';
import type { Airport, DailyFare } from './providers/types.ts';
import { cityPl } from '../../shared/city-names.ts';

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;

  CREATE TABLE IF NOT EXISTS airports (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    country TEXT NOT NULL,
    country_code TEXT NOT NULL,
    lat REAL,
    lon REAL,
    tz TEXT,
    source TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  -- Aktualny kalendarz cen: najtańszy lot danego dnia na trasie u danego dostawcy
  CREATE TABLE IF NOT EXISTS fares (
    provider TEXT NOT NULL,
    origin TEXT NOT NULL,
    dest TEXT NOT NULL,
    date TEXT NOT NULL,
    dep_time TEXT,
    arr_time TEXT,
    price REAL NOT NULL,
    prev_price REAL,
    currency TEXT NOT NULL,
    carrier TEXT,
    flight_no TEXT,
    deeplink TEXT,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (provider, origin, dest, date)
  );
  CREATE INDEX IF NOT EXISTS fares_route ON fares (origin, dest, date);

  -- Historia zmian cen (zapisywana tylko gdy cena się zmienia) — baza do oceny "typowej ceny"
  CREATE TABLE IF NOT EXISTS fare_history (
    provider TEXT NOT NULL,
    origin TEXT NOT NULL,
    dest TEXT NOT NULL,
    date TEXT NOT NULL,
    price REAL NOT NULL,
    observed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS fare_history_route ON fare_history (origin, dest, observed_at);

  CREATE TABLE IF NOT EXISTS scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL,
    fares_count INTEGER DEFAULT 0,
    routes_count INTEGER DEFAULT 0,
    error TEXT
  );
`);

// kolumna dodana później (bilety z przesiadką) — starsze bazy z cache GitHub Actions jej nie mają
try {
  db.exec('ALTER TABLE fares ADD COLUMN stops INTEGER');
} catch {
  // kolumna już jest
}

const nowIso = () => new Date().toISOString();

const upsertAirportStmt = db.prepare(`
  INSERT INTO airports (code, name, city, country, country_code, lat, lon, tz, source, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(code) DO UPDATE SET
    name = excluded.name, city = excluded.city, country = excluded.country,
    country_code = excluded.country_code, lat = excluded.lat, lon = excluded.lon,
    tz = excluded.tz, source = excluded.source, updated_at = excluded.updated_at
  WHERE airports.source = excluded.source OR excluded.source = 'ryanair'
`);

export function upsertAirport(a: Airport, source: string) {
  upsertAirportStmt.run(a.code, a.name, a.city, a.country, a.countryCode, a.lat, a.lon, a.tz ?? null, source, nowIso());
}

for (const [code, a] of Object.entries(HOME_AIRPORTS)) {
  upsertAirport({ code, ...a }, 'ryanair');
}

export function getAirports(): Map<string, Airport> {
  const rows = db.prepare('SELECT * FROM airports').all() as any[];
  return new Map(
    rows.map((r) => [
      r.code,
      {
        code: r.code,
        name: r.name,
        city: cityPl(r.code, r.city),
        country: r.country,
        countryCode: r.country_code,
        // błędne współrzędne u dostawcy (np. BEM z dodatnią długością — w Algierii) poprawiamy ręcznie
        lat: AIRPORT_FIX[r.code]?.[0] ?? r.lat,
        lon: AIRPORT_FIX[r.code]?.[1] ?? r.lon,
        tz: r.tz,
      },
    ]),
  );
}

/**
 * Zastępuje kalendarz cen trasy (od dziś) nowymi danymi.
 * Zachowuje poprzednią cenę (do pokazania spadków) i dopisuje zmiany do historii.
 */
export function replaceRouteFares(provider: string, origin: string, dest: string, fromDate: string, fares: DailyFare[]) {
  const existing = new Map(
    (
      db
        .prepare('SELECT date, price, prev_price FROM fares WHERE provider = ? AND origin = ? AND dest = ? AND date >= ?')
        .all(provider, origin, dest, fromDate) as any[]
    ).map((r) => [r.date as string, r as { price: number; prev_price: number | null }]),
  );
  const ts = nowIso();
  const del = db.prepare('DELETE FROM fares WHERE provider = ? AND origin = ? AND dest = ? AND date >= ?');
  const ins = db.prepare(`
    INSERT OR REPLACE INTO fares (provider, origin, dest, date, dep_time, arr_time, price, prev_price, currency, carrier, flight_no, deeplink, fetched_at, stops)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const hist = db.prepare('INSERT INTO fare_history (provider, origin, dest, date, price, observed_at) VALUES (?, ?, ?, ?, ?, ?)');

  db.exec('BEGIN');
  try {
    del.run(provider, origin, dest, fromDate);
    for (const f of fares) {
      const old = existing.get(f.date);
      const changed = !old || Math.abs(old.price - f.price) >= 0.01;
      const prev = old ? (changed ? old.price : old.prev_price) : null;
      ins.run(provider, origin, dest, f.date, f.depTime, f.arrTime, f.price, prev, f.currency, f.carrier, f.flightNo, f.deeplink, ts, f.stops ?? null);
      if (changed) hist.run(provider, origin, dest, f.date, f.price, ts);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Usuwa przeszłe loty i stare wpisy historii, by baza nie rosła bez końca. */
export function pruneOld(today: string) {
  db.prepare('DELETE FROM fares WHERE date < ?').run(today);
  const cutoff = new Date(Date.now() - 365 * 864e5).toISOString();
  db.prepare('DELETE FROM fare_history WHERE observed_at < ?').run(cutoff);
}
