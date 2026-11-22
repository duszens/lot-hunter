import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendars, type Fare } from '../../shared/engine.ts';
import { dayTrips } from '../../shared/daytrips.ts';
import { leaveWindows, planLeave } from '../../shared/leave-planner.ts';
import { parseTrip } from '../../shared/nl-search.ts';
import { COUNTRY_INFO } from '../../shared/travel-info.ts';
import { COUNTRY_TIPS, practicalLines } from '../../shared/country-tips.ts';

const fare = (origin: string, dest: string, date: string, price: number, dep: string, arr: string): Fare => ({
  provider: 'ryanair', origin, dest, date, depTime: `${date}T${dep}`, arrTime: `${date}T${arr}`, price, prevPrice: null, carrier: 'FR', link: null,
});

test('jednodniowe wypady: powrót tego samego dnia i minimum godzin w mieście', () => {
  const cal = buildCalendars(
    [
      fare('KRK', 'BGY', '2027-01-22', 80, '06:00', '07:50'),
      fare('BGY', 'KRK', '2027-01-22', 90, '20:00', '21:50'),
      // za mało czasu: przylot 12:00, odlot 14:00
      fare('KRK', 'STN', '2027-01-23', 50, '10:30', '12:00'),
      fare('STN', 'KRK', '2027-01-23', 50, '14:00', '17:30'),
    ],
    '2027-01-01',
  );
  const ap = new Map([
    ['KRK', { lat: 50.08, lon: 19.78, tz: 'Europe/Warsaw' }],
    ['BGY', { lat: 45.67, lon: 9.7, tz: 'Europe/Rome' }],
    ['STN', { lat: 51.88, lon: 0.24, tz: 'Europe/London' }],
  ]);
  const r = dayTrips(cal, ap, { origins: ['KRK'], mixAirports: false, from: '2027-01-01', to: '2027-02-01', minHours: 4, weekendOnly: false });
  assert.equal(r.length, 1);
  assert.equal(r[0].dest, 'BGY');
  assert.equal(r[0].price, 170);
  assert.ok(r[0].hours > 9 && r[0].hours < 10);
});

test('planer urlopu: okna zaczynają i kończą się w dni wolne, budżet urlopu jest przestrzegany', () => {
  for (const w of leaveWindows(2027)) {
    assert.ok(w.days >= 3);
    assert.ok(w.leave === 0 || w.days / w.leave >= 1.4);
  }
  const p = planLeave({ year: 2027, leave: 26, trips: 5, summer: true });
  assert.ok(p.leave <= 26);
  assert.ok(p.windows.length <= 5);
  assert.ok(p.windows.some((w) => w.days >= 9 && w.start >= '2027-06-01' && w.end <= '2027-09-30'));
  // okna nie nachodzą na siebie
  for (let i = 1; i < p.windows.length; i++) assert.ok(p.windows[i].start > p.windows[i - 1].end);
  // 0 dni urlopu: tylko długie weekendy ze świętami
  const z = planLeave({ year: 2027, leave: 0, trips: 8, summer: false });
  assert.equal(z.leave, 0);
  assert.ok(z.windows.every((w) => w.holidays.length > 0));
});

test('opis wyjazdu: długość lotu', () => {
  const ctx = { today: '2026-11-22', destinations: [], countries: [] };
  assert.equal(parseTrip('do 3 h lotu w lutym', ctx).patch.maxFlight, 180);
  assert.equal(parseTrip('max 2,5 godziny lotu', ctx).patch.maxFlight, 150);
  assert.equal(parseTrip('krótki lot, ciepło', ctx).patch.maxFlight, 120);
});

test('informacje praktyczne dla każdego kraju z danymi o dokumentach', () => {
  for (const cc of Object.keys(COUNTRY_INFO)) {
    assert.ok(COUNTRY_TIPS[cc], `brak wskazówek dla ${cc}`);
    assert.ok(practicalLines(cc).length >= 3);
  }
  assert.ok(practicalLines('ma').some((l) => l.kind === 'roaming'));
  assert.ok(!practicalLines('es').some((l) => l.kind === 'roaming'));
});
