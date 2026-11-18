/** Informacje o lotniskach, kierunkach i stanie skanu — dla API i dla eksportu statycznego. */
import { config } from './config.ts';
import { db, getAirports } from './db.ts';
import { lastScan, providers, scanState } from './scanner.ts';
import type { Meta } from '../../shared/static-data.ts';

export function buildMeta(): Meta {
  const airports = getAirports();
  const destRows = db
    .prepare(`SELECT DISTINCT dest AS code FROM fares WHERE origin IN (${config.origins.map(() => '?').join(',')})`)
    .all(...config.origins) as { code: string }[];
  const geo = (a: NonNullable<ReturnType<typeof airports.get>>) => ({
    code: a.code,
    city: a.city,
    name: a.name,
    country: a.country,
    countryCode: a.countryCode,
    lat: a.lat,
    lon: a.lon,
  });
  const destinations = destRows
    .map((r) => airports.get(r.code))
    .filter((a) => a && !config.origins.includes(a.code))
    .map((a) => geo(a!))
    .sort((a, b) => a.city.localeCompare(b.city, 'pl'));
  const countries = [...new Map(destinations.map((d) => [d.countryCode, d.country])).entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const fareCount = (db.prepare('SELECT COUNT(*) AS n FROM fares').get() as { n: number }).n;
  const last = lastScan();

  return {
    origins: config.origins.flatMap((c) => {
      const a = airports.get(c);
      return a ? [geo(a)] : [];
    }),
    destinations,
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
  };
}
