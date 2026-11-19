/**
 * Testy dostawcy Travelpayouts bez sieci: podmieniamy fetch na symulację API.
 * Uruchom: npm test
 */
process.env.TRAVELPAYOUTS_TOKEN = 'test-token';
process.env.DB_PATH = ':memory:';

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { travelpayouts } = await import('../src/providers/travelpayouts.ts');
type Ctx = Parameters<typeof travelpayouts.scan>[0];

const realFetch = globalThis.fetch;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ticket = (o: string, d: string, date: string, price: number, airline = 'W6') => ({
  origin: o,
  destination: d,
  origin_airport: o,
  destination_airport: d,
  price,
  airline,
  flight_number: 1234,
  departure_at: `${date}T06:20:00+01:00`,
  return_at: '',
  transfers: 0,
  return_transfers: 0,
  duration: 150,
  duration_to: 150,
  duration_back: 0,
  link: `/search/${o}0112${d}1?t=x`,
});

const reference = (url: string) => {
  if (url.includes('/data/en/airports.json'))
    return json([
      { code: 'KTW', name: 'Katowice', city_code: 'KTW', country_code: 'PL', time_zone: 'Europe/Warsaw', coordinates: { lat: 50.47, lon: 19.08 }, iata_type: 'airport', flightable: true },
      { code: 'LTN', name: 'Luton', city_code: 'LON', country_code: 'GB', time_zone: 'Europe/London', coordinates: { lat: 51.87, lon: -0.37 }, iata_type: 'airport', flightable: true },
    ]);
  if (url.includes('/data/en/cities.json'))
    return json([
      { code: 'KTW', name: 'Katowice' },
      { code: 'LON', name: 'London', name_translations: { pl: 'Londyn' } },
    ]);
  return null;
};

function makeCtx() {
  const saved: { origin: string; dest: string; fares: { date: string; price: number; carrier: string | null }[] }[] = [];
  const airports: string[] = [];
  const logs: string[] = [];
  const ctx: Ctx = {
    origins: ['KTW'],
    homeAirports: ['KTW'],
    directDests: new Set(),
    dateFrom: '2026-12-01',
    dateTo: '2026-12-31',
    currency: 'PLN',
    save: (c) => saved.push(c),
    saveAirport: (a) => airports.push(`${a.code}:${a.city}:${a.country}`),
    run: (t) => t(),
    progress: () => {},
    log: (m) => logs.push(m),
  };
  return { ctx, saved, airports, logs };
}

test('zbiera wyloty i powroty, wybiera najtańszy bilet dnia, nazywa przewoźników', async () => {
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    const ref = reference(url);
    if (ref) return ref;
    seen.push(url);
    const q = new URL(url).searchParams;
    assert.equal(q.get('token'), 'test-token');
    if (q.get('origin') === 'KTW')
      return json({ success: true, currency: 'pln', data: [ticket('KTW', 'LTN', '2026-12-05', 189), ticket('KTW', 'LTN', '2026-12-05', 149), ticket('KTW', 'LTN', '2026-12-09', 99, 'LO')] });
    if (q.get('destination') === 'KTW') return json({ success: true, currency: 'pln', data: [ticket('LTN', 'KTW', '2026-12-08', 120)] });
    return json({ success: true, data: [] });
  }) as typeof fetch;

  const { ctx, saved, airports } = makeCtx();
  await travelpayouts.scan(ctx);
  globalThis.fetch = realFetch;

  const out = saved.find((s) => s.origin === 'KTW' && s.dest === 'LTN');
  const back = saved.find((s) => s.origin === 'LTN' && s.dest === 'KTW');
  assert.ok(out && back);
  assert.deepEqual(
    out.fares.map((f) => [f.date, f.price, f.carrier]).sort(),
    [
      ['2026-12-05', 149, 'Wizz Air'],
      ['2026-12-09', 99, 'LOT'],
    ],
  );
  assert.equal(back.fares[0].price, 120);
  assert.ok(airports.some((a) => a.startsWith('LTN:Londyn:')), `lotniska: ${airports}`);
  assert.ok(seen.every((u) => new URL(u).searchParams.get('direct') === 'true'));
});

test('gdy API odrzuca zapytanie tylko o lotnisko docelowe, pyta o powroty trasa po trasie', async () => {
  const perRoute: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    const ref = reference(url);
    if (ref) return ref;
    const q = new URL(url).searchParams;
    if (q.get('origin') === 'KTW') return json({ success: true, data: [ticket('KTW', 'LTN', '2026-12-05', 149)] });
    if (!q.get('origin') && q.get('destination') === 'KTW') return json({ success: false, data: null, error: 'origin is required' }, 400);
    if (q.get('origin') === 'LTN' && q.get('destination') === 'KTW') {
      perRoute.push(url);
      return json({ success: true, data: [ticket('LTN', 'KTW', '2026-12-10', 111)] });
    }
    return json({ success: true, data: [] });
  }) as typeof fetch;

  const { ctx, saved, logs } = makeCtx();
  await travelpayouts.scan(ctx);
  globalThis.fetch = realFetch;

  assert.ok(perRoute.length > 0, 'brak zapytań trasa po trasie');
  assert.equal(saved.find((s) => s.origin === 'LTN')?.fares[0].price, 111);
  assert.ok(logs.some((l) => l.includes('trasa') || l.includes('osobno')));
});

test('odrzucony token (401) kończy skan czytelnym błędem', async () => {
  globalThis.fetch = (async (input: string | URL) => reference(String(input)) ?? new Response('Unauthorized', { status: 401 })) as typeof fetch;
  const { ctx } = makeCtx();
  await assert.rejects(travelpayouts.scan(ctx), /token odrzucony/);
  globalThis.fetch = realFetch;
});
