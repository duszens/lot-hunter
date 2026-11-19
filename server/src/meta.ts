/** Informacje o lotniskach, kierunkach i stanie skanu — dla API i dla eksportu statycznego. */
import { config } from './config.ts';
import { db, getAirports } from './db.ts';
import { lastScan, providers, scanState } from './scanner.ts';
import type { Meta } from '../../shared/static-data.ts';

export function buildMeta(): Meta {
  const airports = getAirports();
  const destRows = db
    .prepare(`SELECT DISTINCT origin, dest AS code FROM fares WHERE provider != 'tp-conn' AND origin IN (${config.origins.map(() => '?').join(',')})`)
    .all(...config.origins) as { origin: string; code: string }[];
  // z których lotnisk wylotu jest lot do kierunku (mapa pokazuje tylko kierunki z wybranych lotnisk)
  const from = new Map<string, string[]>();
  for (const r of destRows) from.set(r.code, [...(from.get(r.code) ?? []), r.origin]);
  const geo = (a: NonNullable<ReturnType<typeof airports.get>>) => ({
    code: a.code,
    city: a.city,
    name: a.name,
    country: a.country,
    countryCode: a.countryCode,
    lat: a.lat,
    lon: a.lon,
  });
  const destinations = [...from.keys()]
    .map((code) => airports.get(code))
    .filter((a) => a && !config.origins.includes(a.code))
    .map((a) => ({ ...geo(a!), from: from.get(a!.code)!.sort() }))
    .sort((a, b) => a.city.localeCompare(b.city, 'pl'));
  // kierunki tylko z przesiadką: odcinki z lotnisk przesiadkowych do miejsc bez lotu bezpośredniego
  const direct = new Set(from.keys());
  const viaRows = config.hubs.length
    ? (db
        .prepare(`SELECT DISTINCT origin AS hub, dest AS code FROM fares WHERE provider = 'ryanair-hubs' AND origin IN (${config.hubs.map(() => '?').join(',')})`)
        .all(...config.hubs) as { hub: string; code: string }[])
    : [];
  const via = new Map<string, string[]>();
  for (const r of viaRows) if (!direct.has(r.code) && !config.origins.includes(r.code)) via.set(r.code, [...(via.get(r.code) ?? []), r.hub]);
  // bilety z przesiadką (jedna rezerwacja, np. LOT przez Warszawę) — kierunek bez lotniska przesiadkowego „zrób to sam”
  const ticketRows = db
    .prepare(`SELECT DISTINCT dest AS code FROM fares WHERE provider = 'tp-conn' AND origin IN (${config.origins.map(() => '?').join(',')})`)
    .all(...config.origins) as { code: string }[];
  const ticket = new Set<string>();
  for (const r of ticketRows) {
    if (direct.has(r.code) || config.origins.includes(r.code)) continue;
    ticket.add(r.code);
    if (!via.has(r.code)) via.set(r.code, []);
  }
  const viaDestinations = [...via.keys()]
    .map((code) => airports.get(code))
    .filter((a) => a != null)
    .map((a) => ({ ...geo(a!), via: via.get(a!.code)!.sort(), ...(ticket.has(a!.code) ? { ticket: true } : {}) }))
    .sort((a, b) => a.city.localeCompare(b.city, 'pl'));
  const countries = [...new Map([...destinations, ...viaDestinations].map((d) => [d.countryCode, d.country])).entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const fareCount = (db.prepare('SELECT COUNT(*) AS n FROM fares').get() as { n: number }).n;
  const last = lastScan();

  return {
    origins: config.origins.flatMap((c) => {
      const a = airports.get(c);
      return a ? [{ ...geo(a), extra: !config.homeOrigins.includes(c) }] : [];
    }),
    destinations,
    viaDestinations,
    countries,
    providers: providers.map((p) => ({
      id: p.id,
      label: p.label,
      enabled: p.enabled(),
      status: scanState.providers[p.id] ?? null,
    })),
    fareCount,
    lastScan: last ? { finishedAt: last.finished_at, fares: last.fares_count, routes: last.routes_count } : null,
    scan: { running: scanState.running, startedAt: scanState.startedAt, total: scanState.total, done: scanState.done, lastError: scanState.lastError },
    horizonDays: config.horizonDays,
    // odcinki przesiadek pobiera tylko pełny skan — ich czas = czas ostatniego pełnego skanu
    fullScanAt:
      (db.prepare("SELECT MAX(fetched_at) AS t FROM fares WHERE provider = 'ryanair-hubs'").get() as { t: string | null }).t ?? null,
  };
}
