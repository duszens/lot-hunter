import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendars, type Fare } from '../../shared/engine.ts';
import { meetUp, multiCity } from '../../shared/trips.ts';
import { parseTrip } from '../../shared/nl-search.ts';
import { routeTrend } from '../../shared/route-history.ts';
import { monthRanges, monthsFor } from '../../shared/best-months.ts';
import { bagPrice, parkingCost, tripCost } from '../../shared/trip.ts';
import { schoolBreaks } from '../../shared/school.ts';
import { leadAdvice } from '../../shared/route-history.ts';

const f = (origin: string, dest: string, date: string, price: number): Fare => ({
  provider: 'ryanair', origin, dest, date, depTime: `${date}T10:00`, arrTime: `${date}T12:00`, price, prevPrice: null, carrier: 'Ryanair', link: null,
});

test('wycieczka po kilku miastach: najtańsza kolejność i noce', () => {
  const home = buildCalendars([f('KTW', 'AGP', '2027-01-10', 100), f('KTW', 'SVQ', '2027-01-10', 300), f('SVQ', 'KRK', '2027-01-15', 90), f('AGP', 'KRK', '2027-01-15', 400)], '2027-01-01');
  const pairs = buildCalendars([f('AGP', 'SVQ', '2027-01-13', 40), f('SVQ', 'AGP', '2027-01-13', 40)], '2027-01-01');
  const r = multiCity(home, pairs, { origins: ['KTW', 'KRK'], mixAirports: true, stops: ['SVQ', 'AGP'], anyOrder: true, from: '2027-01-02', to: '2027-01-31', minNights: 2, maxNights: 3 });
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].stops, ['AGP', 'SVQ']);
  assert.deepEqual(r[0].nights, [3, 2]);
  assert.equal(r[0].total, 230);
});

test('wspólny kierunek: ten sam termin, każdy ze swojego lotniska', () => {
  const cal = buildCalendars(
    [f('KTW', 'BCN', '2027-02-05', 100), f('BCN', 'KTW', '2027-02-08', 120), f('WRO', 'BCN', '2027-02-05', 150), f('BCN', 'WRO', '2027-02-08', 90), f('WRO', 'BCN', '2027-02-06', 50)],
    '2027-01-01',
  );
  const r = meetUp(cal, { groups: [['KTW'], ['WRO']], from: '2027-02-01', to: '2027-02-28', minNights: 2, maxNights: 4 }, () => 'es');
  assert.equal(r.length, 1);
  assert.equal(r[0].outDate, '2027-02-05');
  assert.equal(r[0].total, 460);
});

test('opis wyjazdu → filtry', () => {
  const ctx = { today: '2026-11-21', destinations: [{ code: 'FCO', city: 'Rzym', countryCode: 'it' }], countries: [{ code: 'gr', name: 'Grecja' }] };
  const a = parseTrip('ciepło w lutym do 500 zł na 4 dni z Katowic', ctx).patch;
  assert.deepEqual([a.month, a.minNights, a.maxPrice, a.origins], ['2027-02', 3, 500, ['KTW']]);
  const b = parseTrip('weekend w Rzymie bez urlopu', ctx).patch;
  assert.deepEqual([b.dest, b.weekendOnly, b.maxLeave], ['FCO', true, 0]);
  assert.deepEqual(parseTrip('plaża w Grecji 3-5 nocy', ctx).patch.countries, ['gr']);
  assert.equal(parseTrip('plaża w Grecji 3-5 nocy', ctx).patch.maxNights, 5);
});

test('historia ceny trasy: najniżej od X dni', () => {
  const t = routeTrend({ version: 1, start: '2026-11-01', routes: { 'KTW-AGP': [200, 150, null, 180, 190, 170, 160, 160, 165, 140] } }, 'KTW-AGP')!;
  assert.equal(t.now, 140);
  assert.equal(t.allTimeLow, true);
  assert.equal(t.lowestForDays, 9);
  const u = routeTrend({ version: 1, start: '2026-11-01', routes: { x: [100, 200, 190, 180, 170, 160, 150, 140, 130, 120] } }, 'x')!;
  assert.equal(u.allTimeLow, false);
  assert.equal(u.lowestForDays, 9);
});

test('najlepsze miesiące', () => {
  const m = monthsFor('AGP')!;
  assert.equal(m.length, 12);
  assert.ok(m.some((r) => r.best));
  assert.equal(monthRanges([11, 0, 1, 5]), 'cze, gru–lut');
});

test('bagaż wg długości trasy i sezonu, parking', () => {
  assert.equal(bagPrice('checked', 600, '2027-03-10'), 95);
  assert.equal(bagPrice('checked', 3000, '2027-07-10'), 220);
  assert.equal(bagPrice('none', 3000), 0);
  assert.equal(parkingCost(15, 7), 81);
  const c = tripCost({ people: 2, bagCost: 0, bag: 'cabin', transfer: { KTW: 20 }, parking: { KTW: 15 } }, 300, [
    { from: 'KTW', to: 'AGP', date: '2027-03-01' },
    { from: 'AGP', to: 'KTW', date: '2027-03-07' },
  ], ['KTW'], null, { spendDays: 0, priceLevel: null, activeDays: null, km: 2300 });
  assert.equal(c.bags, 170);
  assert.equal(c.transfer, 40 + 41);
});

test('ferie i przerwy szkolne', () => {
  const s = schoolBreaks('2026-11-21');
  const f1 = s.find((x) => x.id === 'szk:2027-ferie-1')!;
  assert.equal(f1.days, 16);
  assert.equal(f1.leave, 10);
  assert.ok(f1.school && f1.region?.startsWith('śląskie'));
  assert.equal(schoolBreaks('2027-03-01').some((x) => x.id === 'szk:2027-ferie-1'), false);
});

test('porada z krzywej cena a czas do wylotu', () => {
  const f = { version: 1 as const, start: '2026-11-01', routes: {}, lead: { global: [1.6, 1.3, 1.1, 0.95, 0.9, 1], routes: {} } };
  const a = leadAdvice(f, 'KTW-AGP', 40)!;
  assert.equal(a.bucket, 3);
  assert.equal(a.tone, 'buy');
  assert.equal(leadAdvice(f, 'KTW-AGP', 3)!.bucket, 0);
});
