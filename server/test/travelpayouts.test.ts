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
      // do testu biletów z przesiadką (dane referencyjne wczytywane raz na moduł)
      { code: 'LHR', name: 'Heathrow', city_code: 'LON', country_code: 'GB', time_zone: 'Europe/London', coordinates: { lat: 51.47, lon: -0.45 }, iata_type: 'airport', flightable: true },
      { code: 'LIS', name: 'Lisbon', city_code: 'LIS', country_code: 'PT', time_zone: 'Europe/Lisbon', coordinates: { lat: 38.78, lon: -9.13 }, iata_type: 'airport', flightable: true },
      { code: 'GDN', name: 'Gdansk', city_code: 'GDN', country_code: 'PL', time_zone: 'Europe/Warsaw', coordinates: { lat: 54.38, lon: 18.47 }, iata_type: 'airport', flightable: true },
      { code: 'BKK', name: 'Bangkok', city_code: 'BKK', country_code: 'TH', time_zone: 'Asia/Bangkok', coordinates: { lat: 13.69, lon: 100.75 }, iata_type: 'airport', flightable: true },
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

test('bilety z przesiadką: tylko 1 przesiadka, kierunki bez lotu bezpośredniego, godzina przylotu w strefie celu', async () => {
  const { travelpayoutsConn } = await import('../src/providers/travelpayouts.ts');
  const conn = (o: string, d: string, date: string, price: number, transfers: number, minutes = 300) => ({
    ...ticket(o, d, date, price, 'LO'),
    transfers,
    duration: minutes,
    duration_to: minutes,
  });
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    const ref = reference(url);
    if (ref) return ref;
    const q = new URL(url).searchParams;
    assert.equal(q.get('direct'), 'false');
    if (q.get('origin') === 'KTW')
      return json({
        success: true,
        currency: 'pln',
        data: [
          conn('KTW', 'LIS', '2026-12-05', 600, 1), // 06:20 +01:00 + 300 min = 10:20 UTC = 10:20 w Lizbonie
          conn('KTW', 'LIS', '2026-12-05', 500, 2), // dwie przesiadki — pomijamy
          conn('KTW', 'LHR', '2026-12-05', 300, 1), // Londyn ma lot bezpośredni (LTN) — pomijamy
          conn('KTW', 'GDN', '2026-12-05', 200, 1), // Polska — pomijamy
          conn('KTW', 'BKK', '2026-12-05', 1900, 1, 900), // za daleko
        ],
      });
    return json({ success: true, currency: 'pln', data: [conn('LIS', 'KTW', '2026-12-09', 650, 1)] });
  }) as typeof fetch;
  try {
    const { ctx, saved } = makeCtx();
    ctx.directDests = new Set(['LTN']);
    await travelpayoutsConn.scan(ctx);
    const out = saved.find((s) => s.origin === 'KTW')!;
    assert.deepEqual(saved.map((s) => `${s.origin}-${s.dest}`).sort(), ['KTW-LIS', 'LIS-KTW']);
    assert.equal(out.fares.length, 1);
    const f = out.fares[0] as unknown as { price: number; stops: number; arrTime: string };
    assert.equal(f.price, 600);
    assert.equal(f.stops, 1);
    assert.equal(f.arrTime, '2026-12-05T10:20:00');
  } finally {
    globalThis.fetch = realFetch;
  }
});
