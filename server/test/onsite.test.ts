import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localToUtc, sunDay, utcToLocal } from '../../shared/sun.ts';
import { onSiteTime } from '../../shared/onsite.ts';
import { tripCost } from '../../shared/trip.ts';

test('długość dnia i zachód słońca', () => {
  const june = sunDay(52.23, 21.01, '2026-06-21', 'Europe/Warsaw'); // Warszawa
  assert.ok(june.hours > 16.5 && june.hours < 17, `czerwiec: ${june.hours}`);
  assert.match(june.sunset!, /^21:0\d$/);
  const dec = sunDay(52.23, 21.01, '2026-12-21', 'Europe/Warsaw');
  assert.ok(dec.hours > 7.5 && dec.hours < 8, `grudzień: ${dec.hours}`);
  assert.equal(sunDay(78.2, 15.6, '2026-12-21').hours, 0); // noc polarna
});

test('strefy czasowe', () => {
  assert.equal(new Date(localToUtc('2026-07-01T12:00', 'Europe/Warsaw')).toISOString(), '2026-07-01T10:00:00.000Z');
  assert.equal(new Date(localToUtc('2026-01-01T12:00', 'Europe/London')).toISOString(), '2026-01-01T12:00:00.000Z');
  assert.equal(utcToLocal(Date.parse('2026-07-01T10:00:00Z'), 'Europe/Athens'), '2026-07-01T13:00');
});

test('czas na miejscu: późny przylot, wczesny odlot', () => {
  const ncl = { lat: 55.04, lon: -1.69, tz: 'Europe/London' };
  const krk = { lat: 50.08, lon: 19.78, tz: 'Europe/Warsaw' };
  // przylot czw 22:30, odlot sob 13:05 → od 23:30 do 11:05: pt 8–22 (14 h) + sob 8–11:05 (3 h)
  const s = onSiteTime(
    { depTime: '2026-12-03T20:50', arrTime: '2026-12-03T22:30' },
    { depTime: '2026-12-05T13:05', arrTime: null },
    krk,
    ncl,
    ncl,
  )!;
  assert.equal(s.activeHours, 17);
  assert.equal(s.days, 1.2);
  assert.equal(s.estimated, false);
});

test('czas na miejscu: przylot szacowany z odległości i stref', () => {
  const ktw = { lat: 50.47, lon: 19.08, tz: 'Europe/Warsaw' };
  const ath = { lat: 37.94, lon: 23.94, tz: 'Europe/Athens' };
  const s = onSiteTime(
    { depTime: '2026-07-10T06:00', arrTime: null },
    { depTime: '2026-07-12T20:00', arrTime: null },
    ktw,
    ath,
    ath,
  )!;
  // ok. 1460 km → 35 + 110 min; 06:00 w Polsce = 07:00 w Atenach, przylot ok. 09:23
  assert.equal(s.estimated, true);
  assert.equal(s.arrival, '2026-07-10T09:23');
});

test('pełny koszt z wydatkami na miejscu', () => {
  const c = tripCost(
    { people: 2, bagCost: 70, transfer: { KTW: 30 }, dailySpend: 200 },
    300,
    [{ from: 'KTW', to: 'ATH' }, { from: 'ATH', to: 'KTW' }],
    ['KTW'],
    800,
    { spendDays: 4, priceLevel: 1.18, activeDays: 2.5 },
  );
  assert.deepEqual(c, { flights: 300, bags: 140, transfer: 60, hotel: 400, cityTransfer: 0, spending: 944, total: 1844, perDay: 738 });
});

test('pełny koszt z dojazdem z lotniska do miasta', () => {
  const c = tripCost({ people: 2, bagCost: 0, transfer: {} }, 300, [{ from: 'KTW', to: 'ATH' }], ['KTW'], null, {
    spendDays: 0,
    priceLevel: null,
    activeDays: null,
    cityTransfer: 85,
  });
  assert.equal(c.cityTransfer, 85);
  assert.equal(c.total, 385);
});
