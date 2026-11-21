import { config } from './config.ts';
import { addDays, todayPL } from './dates.ts';
import { db, pruneOld, replaceRouteFares, upsertAirport } from './db.ts';
import { ryanair, ryanairFar, ryanairHubs, ryanairPairs } from './providers/ryanair.ts';
import { travelpayouts, travelpayoutsConn } from './providers/travelpayouts.ts';
import type { FlightProvider } from './providers/types.ts';
import { loadDataset } from './deals.ts';
import { findDeals, type DealQuery } from '../../shared/engine.ts';
import { scanHotels, type StayRequest } from './hotels/xotelo.ts';

// kolejność ma znaczenie: przesiadki na końcu, gdy już wiadomo, dokąd są loty bezpośrednie
export const providers: FlightProvider[] = [ryanair, travelpayouts, ryanairHubs, travelpayoutsConn, ryanairFar, ryanairPairs];

/**
 * Źródła skanowane raz na dobę (dalsze lotniska wylotu, loty między kierunkami) — tylko w pełnym skanie
 * (bez SKIP_HUBS) i gdy ostatnie dane są starsze niż ~20 h. Oszczędza minuty GitHub Actions.
 */
const DAILY = new Set(['ryanair-far', 'ryanair-pairs']);
function dailyDue(id: string) {
  if (process.env.SKIP_HUBS === '1') return false;
  if (process.env.FORCE_DAILY === '1') return true;
  const t = (db.prepare('SELECT MAX(fetched_at) AS t FROM fares WHERE provider = ?').get(id) as { t: string | null }).t;
  return !t || Date.now() - Date.parse(t) > 20 * 3600e3;
}

export interface ScanState {
  running: boolean;
  startedAt: string | null;
  total: number;
  done: number;
  lastError: string | null;
  /** Wynik ostatniego skanu dla każdego źródła. */
  providers: Record<string, { ok: boolean; routes: number; error: string | null; at: string }>;
}

export const scanState: ScanState = {
  running: false,
  startedAt: null,
  total: 0,
  done: 0,
  lastError: null,
  providers: {},
};

function limiter(concurrency: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= concurrency) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await task();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

export function lastScan() {
  return (
    (db.prepare("SELECT * FROM scans WHERE status = 'ok' ORDER BY id DESC LIMIT 1").get() as
      | { id: number; started_at: string; finished_at: string; fares_count: number; routes_count: number }
      | undefined) ?? null
  );
}

export async function runScan(log: (m: string) => void = console.log): Promise<{ ok: boolean; fares: number }> {
  if (scanState.running) return { ok: false, fares: 0 };
  const startedAt = new Date().toISOString();
  Object.assign(scanState, { running: true, startedAt, total: 0, done: 0, lastError: null });
  const scanId = Number(
    db.prepare("INSERT INTO scans (started_at, status) VALUES (?, 'running')").run(startedAt).lastInsertRowid,
  );

  const today = todayPL();
  const dateFrom = addDays(today, 1);
  const dateTo = addDays(today, config.horizonDays);
  let fares = 0;
  let routes = 0;

  try {
    for (const p of providers.filter((p) => p.enabled())) {
      if (DAILY.has(p.id) && !dailyDue(p.id)) {
        log(`${p.label}: pominięte (dane sprzed mniej niż doby)`);
        continue;
      }
      const froms = p === ryanairHubs ? config.hubs : p === ryanairFar ? config.farOrigins : p === ryanairPairs ? ['kierunki'] : config.origins;
      log(`▶ ${p.label}: skanuję ${froms.join(', ')} (${dateFrom} – ${dateTo})`);
      const directDests = new Set(
        (
          db
            .prepare(`SELECT DISTINCT dest FROM fares WHERE provider != 'tp-conn' AND origin IN (${config.origins.map(() => '?').join(',')})`)
            .all(...config.origins) as { dest: string }[]
        ).map((r) => r.dest),
      );
      const t0 = Date.now();
      let providerRoutes = 0;
      try {
        await p.scan({
          origins: config.origins,
          homeAirports: config.origins,
          directDests,
          dateFrom,
          dateTo,
          currency: config.currency,
          run: limiter(config.concurrency),
          saveAirport: (a) => upsertAirport(a, p.id),
          save: (cal) => {
            replaceRouteFares(p.id, cal.origin, cal.dest, dateFrom, cal.fares);
            fares += cal.fares.length;
            providerRoutes++;
          },
          progress: (t, d) => {
            scanState.total += t;
            scanState.done += d;
          },
          log,
        });
      } catch (e) {
        // błąd jednego źródła nie przekreśla danych z pozostałych
        const msg = (e as Error).message;
        scanState.providers[p.id] = { ok: false, routes: providerRoutes, error: msg, at: new Date().toISOString() };
        log(`✖ ${p.label}: ${msg}`);
        continue;
      }
      scanState.providers[p.id] = { ok: true, routes: providerRoutes, error: null, at: new Date().toISOString() };
      routes += providerRoutes;
      // trasy, których dostawca już nie zwrócił (np. zawieszone) — usuwamy stare ceny
      if (providerRoutes > 0) {
        db.prepare('DELETE FROM fares WHERE provider = ? AND fetched_at < ?').run(p.id, startedAt);
      }
      log(`✔ ${p.label}: ${providerRoutes} kierunków w ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    pruneOld(today);
    // wyłączone źródło biletów z przesiadką: usuwamy jego stare ceny, żeby nie zostały na stronie
    if (!travelpayoutsConn.enabled()) db.prepare("DELETE FROM fares WHERE provider = 'tp-conn'").run();
    // SKIP_HOTELS=1: szybki skan samych lotów (GitHub Actions co 2 h); hotele zostają z poprzedniego skanu
    if (process.env.SKIP_HOTELS === '1') log('Hotele: pominięte w tym skanie (SKIP_HOTELS=1)');
    else await scanHotelsForDeals(today, log);
    db.prepare("UPDATE scans SET finished_at = ?, status = 'ok', fares_count = ?, routes_count = ? WHERE id = ?").run(
      new Date().toISOString(),
      fares,
      routes,
      scanId,
    );
    log(`Gotowe: ${fares} cen na ${routes} kierunkach.`);
    return { ok: true, fares };
  } catch (e) {
    const msg = (e as Error).message;
    scanState.lastError = msg;
    db.prepare("UPDATE scans SET finished_at = ?, status = 'error', error = ? WHERE id = ?").run(
      new Date().toISOString(),
      msg,
      scanId,
    );
    log(`✖ Skan przerwany: ${msg}`);
    return { ok: false, fares };
  } finally {
    scanState.running = false;
  }
}

/**
 * Terminy pobytu z najlepszych okazji (jak na stronie z domyślnymi filtrami, potem weekendy)
 * → ceny hoteli na te dokładne daty. Błąd hoteli nie psuje skanu lotów.
 */
async function scanHotelsForDeals(today: string, log: (m: string) => void) {
  try {
    const data = loadDataset(today);
    const base: DealQuery = {
      origins: config.homeOrigins,
      tripType: 'return',
      minNights: 2,
      maxNights: 7,
      mixAirports: true,
      minDiscount: 0.25,
      perRoute: 3,
      sort: 'score',
      limit: 500,
    };
    const stays: StayRequest[] = [];
    // na końcu kierunki z przesiadką — dostają hotele z puli zapytań, która zostanie po zwykłych
    const queries: DealQuery[] = [
      base,
      { ...base, weekendOnly: true },
      ...config.homeOrigins.map((o) => ({ ...base, origins: [o] })),
      { ...base, tripType: 'connect', perRoute: 2 },
    ];
    for (const q of queries) {
      for (const d of findDeals(data, q, today).deals) {
        if (d.stay && d.stay.nights > 0) stays.push({ dest: d.destination.code, checkIn: d.stay.checkIn, checkOut: d.stay.checkOut });
      }
    }
    await scanHotels(stays, log);
  } catch (e) {
    log(`✖ Hotele: ${(e as Error).message}`);
  }
}

/** Uruchamia skan, jeśli ostatni udany jest starszy niż interwał. Sprawdza co 15 min. */
export function startScheduler(log: (m: string) => void) {
  const maybeScan = () => {
    const last = lastScan();
    const age = last ? Date.now() - Date.parse(last.finished_at) : Infinity;
    if (age >= config.scanIntervalHours * 3600e3) void runScan(log);
  };
  // Niedokończone skany z poprzedniego uruchomienia
  db.prepare("UPDATE scans SET status = 'aborted' WHERE status = 'running'").run();
  maybeScan();
  setInterval(maybeScan, 15 * 60e3).unref();
}
