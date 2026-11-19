import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConnections } from '../../shared/connections.ts';
import { buildCalendars, type Airport, type Fare } from '../../shared/engine.ts';

const ap = (code: string, city: string, cc: string, lat: number, lon: number): [string, Airport] => [
  code,
  { code, name: city, city, country: cc, countryCode: cc, lat, lon },
];
const airports = new Map([
  ap('KRK', 'Kraków', 'pl', 50.08, 19.78),
  ap('CRL', 'Bruksela', 'be', 50.46, 4.45),
  ap('ESU', 'As-Sawira', 'ma', 31.4, -9.68),
  ap('HAM', 'Hamburg', 'de', 53.63, 9.99),
  ap('ALC', 'Alicante', 'es', 38.28, -0.56),
]);
const f = (origin: string, dest: string, date: string, dep: string, arr: string, price: number): Fare => ({
  provider: 'ryanair', origin, dest, date, depTime: `${date}T${dep}`, arrTime: `${date}T${arr}`, price, prevPrice: null, carrier: 'Ryanair', link: null,
});

test('przesiadka: czas 3–23 h, najtańsza kombinacja, bez objazdów', () => {
  const cal = buildCalendars(
    [
      f('KRK', 'CRL', '2026-12-05', '06:00', '08:00', 100),
      f('CRL', 'ESU', '2026-12-05', '09:00', '13:00', 50), // tylko 1 h — za mało
      f('CRL', 'ESU', '2026-12-06', '07:00', '11:00', 80), // 23 h — w sam raz
      f('KRK', 'ALC', '2026-12-05', '06:00', '09:30', 90),
      f('ALC', 'HAM', '2026-12-05', '15:00', '18:00', 40), // Kraków → Alicante → Hamburg: objazd
    ],
    '2026-11-19',
  );
  const conn = buildConnections(cal, ['KRK'], airports);
  const esu = conn.get('KRK-ESU')!;
  assert.equal(esu.size, 1);
  const c = esu.get('2026-12-05')!;
  assert.equal(c.price, 180);
  assert.equal(c.via!.hub, 'CRL');
  assert.equal(c.via!.layoverMin, 23 * 60);
  assert.equal(c.arrTime, '2026-12-06T11:00');
  assert.equal(conn.has('KRK-HAM'), false);
});
