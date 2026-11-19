import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cheapestTransit, transferCodes, transferOptions } from '../../shared/airport-transfers.ts';
import { HOTEL_GEO } from '../../shared/hotel-geo.ts';
import { buildCalendars, connectionsFor, type Airport, type Dataset, type Fare } from '../../shared/engine.ts';

const fx = { it: { currency: 'EUR', rate: 4.25, unit: 1 }, gb: { currency: 'GBP', rate: 5, unit: 1 } };

test('dojazd z lotniska: przeliczenie na złote i najtańsza komunikacja', () => {
  const t = transferOptions('BGY', { lat: 45.674, lon: 9.704, countryCode: 'it' }, fx)!;
  assert.equal(t.center.name, 'Bergamo, centrum');
  const best = cheapestTransit(t)!;
  assert.equal(best.price, 3);
  assert.equal(best.pln, 12.75);
  // bez stałej stawki dokładamy szacunek taksówki
  const taxi = t.options.find((o) => o.mode === 'taxi')!;
  assert.ok(taxi.estimated && taxi.pln! > 0);
});

test('lotnisko tylko z taksówką: szacunek z odległości', () => {
  const t = transferOptions('BOH', { lat: 50.78, lon: -1.843, countryCode: 'gb' }, fx)!;
  assert.equal(t.options.length, 1);
  assert.equal(cheapestTransit(t)!.mode, 'taxi');
});

test('dane dojazdów: rozsądne czasy, ceny i współrzędne', () => {
  for (const code of transferCodes()) {
    const t = transferOptions(code, { lat: null, lon: null, countryCode: 'xx' })!;
    assert.ok(Math.abs(t.center.lat) <= 90 && Math.abs(t.center.lon) <= 180, code);
    for (const o of t.options) {
      assert.ok(o.minutes > 0 && o.minutes < 300, `${code} ${o.name}`);
      assert.ok(o.price == null || o.price >= 0, `${code} ${o.name}`);
    }
  }
  // każdy kierunek z hotelami ma też dojazd (poza hubami spoza listy)
  const missing = Object.keys(HOTEL_GEO).filter((c) => !transferCodes().includes(c));
  assert.deepEqual(missing, []);
});

test('bilety z przesiadką trafiają do tras z przesiadką, nie do lotów bezpośrednich', () => {
  const ap = (code: string, lat: number, lon: number, cc = 'xx'): [string, Airport] => [
    code,
    { code, name: code, city: code, country: cc, countryCode: cc, lat, lon },
  ];
  const t = (date: string, price: number, o = 'KRK', d = 'LIS'): Fare => ({
    provider: 'tp-conn', origin: o, dest: d, date, depTime: `${date}T07:00`, arrTime: `${date}T13:00`, price, prevPrice: null, carrier: 'LOT', link: null, stops: 1,
  });
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
  const data: Dataset = {
    airports: new Map([ap('KRK', 50.08, 19.78, 'pl'), ap('LIS', 38.78, -9.14, 'pt')]),
    calendars: buildCalendars([], '2026-11-19'),
    baselines: new Map(),
    homeAirports: ['KRK'],
    tickets: buildCalendars(days.map((d, i) => t(d, 400 + i * 10)), '2026-11-19'),
  };
  assert.equal(data.calendars.has('KRK-LIS'), false);
  const conn = connectionsFor(data);
  assert.equal(conn.calendars.get('KRK-LIS')!.get('2026-12-01')!.stops, 1);
  assert.equal(conn.baselines.get('KRK-LIS'), 420);
});
