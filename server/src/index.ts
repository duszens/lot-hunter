import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { config, ROOT } from './config.ts';
import { findDeals, loadDataset, routeCalendar, type DealQuery } from './deals.ts';
import { SORT_KEYS, weekendGrid } from '../../shared/engine.ts';
import { todayPL } from './dates.ts';
import { buildMeta } from './meta.ts';
import { fetchFx } from './fx.ts';
import type { Meta } from '../../shared/static-data.ts';
import { lastScan, runScan, scanState, startScheduler } from './scanner.ts';

const app = Fastify({ logger: { level: config.production ? 'info' : 'warn' } });
const log = (m: string) => app.log.warn(m);

const list = (v: unknown) =>
  typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
const int = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// kursy NBP zmieniają się raz dziennie
let fxCache: { day: string; fx: Meta['fx'] } | null = null;
app.get('/api/meta', async () => {
  const meta = buildMeta();
  if (fxCache?.day !== todayPL()) {
    fxCache = { day: todayPL(), fx: await fetchFx(meta.countries.map((c) => c.code)).catch(() => undefined) };
  }
  return { ...meta, fx: fxCache.fx };
});

app.get('/api/deals', async (req) => {
  const q = req.query as Record<string, string | undefined>;
  const origins = (list(q.origins) ?? config.origins).filter((o) => config.origins.includes(o));
  const minNights = int(q.minNights, 2, 1, 30);
  const query: DealQuery = {
    origins: origins.length ? origins : config.homeOrigins,
    tripType: q.tripType === 'oneway' || q.tripType === 'openjaw' ? q.tripType : 'return',
    minNights,
    maxNights: Math.max(minNights, int(q.maxNights, 7, 1, 30)),
    dateFrom: isDate(q.dateFrom) ? q.dateFrom : undefined,
    dateTo: isDate(q.dateTo) ? q.dateTo : undefined,
    maxPrice: q.maxPrice ? int(q.maxPrice, 0, 0, 100000) || undefined : undefined,
    countries: list(q.countries),
    dest: q.dest && /^[A-Z]{3}$/.test(q.dest) ? q.dest : undefined,
    weekendOnly: q.weekendOnly === '1' || q.weekendOnly === 'true',
    mixAirports: q.mixAirports !== '0' && q.mixAirports !== 'false',
    backFrom: isDate(q.backFrom) ? q.backFrom : undefined,
    backTo: isDate(q.backTo) ? q.backTo : undefined,
    maxLeave: q.maxLeave != null && q.maxLeave !== '' ? int(q.maxLeave, 0, 0, 30) : undefined,
    minTemp: q.minTemp != null && q.minTemp !== '' ? int(q.minTemp, 0, -20, 45) : undefined,
    maxFlightMin: q.maxFlight ? int(q.maxFlight, 0, 30, 1000) || undefined : undefined,
    trip: q.people
      ? {
          people: int(q.people, 2, 1, 4),
          bagCost: int(q.bag, 0, 0, 1000),
          dailySpend: int(q.spend, 0, 0, 2000),
          transfer: Object.fromEntries(config.origins.map((o) => [o, int(q[`t${o}`], 0, 0, 1000)])),
        }
      : undefined,
    minDiscount: int(q.minDiscount, 25, -100, 90) / 100,
    perRoute: int(q.perRoute, 3, 1, 400),
    allDates: q.allDates === '1',
    minSea: q.minSea != null && q.minSea !== '' ? int(q.minSea, 0, 0, 35) : undefined,
    minDaylight: q.minDaylight != null && q.minDaylight !== '' ? int(q.minDaylight, 0, 0, 24) : undefined,
    budget: q.budget ? int(q.budget, 0, 0, 100000) || undefined : undefined,
    sort: SORT_KEYS.find((s) => s === q.sort) ?? 'score',
    limit: int(q.limit, 120, 1, 500),
  };
  const t0 = performance.now();
  const { deals, candidates } = findDeals(query, fxCache?.fx);
  return { deals, candidates, tookMs: Math.round(performance.now() - t0), query };
});

app.get('/api/routes/:o/:d', async (req, reply) => {
  const { o, d } = req.params as { o: string; d: string };
  const { back, from } = req.query as { back?: string; from?: string };
  const ok = (s?: string) => !s || /^[A-Z]{3}$/.test(s);
  if (!ok(o) || !ok(d) || !ok(back) || !ok(from)) return reply.code(400).send({ error: 'Nieprawidłowy kod lotniska' });
  return routeCalendar(o, d, back, from);
});

app.get('/api/weekends', async (req) => {
  const q = req.query as Record<string, string | undefined>;
  const origins = (list(q.origins) ?? config.origins).filter((o) => config.origins.includes(o));
  return weekendGrid(
    loadDataset(),
    { origins: origins.length ? origins : config.homeOrigins, mixAirports: q.mixAirports !== '0', countries: list(q.countries) },
    todayPL(),
  );
});

app.get('/api/scan', async () => ({ scan: scanState, lastScan: lastScan() }));

app.post('/api/scan', async (_req, reply) => {
  if (scanState.running) return reply.code(409).send({ error: 'Skanowanie już trwa', scan: scanState });
  void runScan(log);
  return reply.code(202).send({ scan: scanState });
});

const dist = resolve(ROOT, 'web/dist');
if (existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Nie znaleziono' }) : reply.sendFile('index.html'),
  );
}

await app.listen({ port: config.port, host: config.host });
console.log(`Lot Hunter API: http://${config.host}:${config.port}`);
startScheduler((m) => console.log(m));
