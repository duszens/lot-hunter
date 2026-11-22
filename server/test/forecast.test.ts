import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceForecast, ratioBucket, type ForecastCell, type HistoryFile } from '../../shared/route-history.ts';

const cells = (c: ForecastCell | null) => Array.from({ length: 30 }, () => c);
const file = (c7: ForecastCell | null, lead3: ForecastCell | null = null): HistoryFile => ({
  version: 1,
  start: '2026-11-01',
  routes: {},
  forecast: {
    since: '2026-11-01',
    days: { 3: 20, 7: 20 },
    cells: { 3: cells(null), 7: cells(c7) },
    leads: { 3: Array(6).fill(lead3), 7: Array(6).fill(null) },
    base: { 'KTW-AGP': 200 },
  },
});

test('przedziały ceny względem typowej', () => {
  assert.equal(ratioBucket(0.5), 0);
  assert.equal(ratioBucket(0.75), 1);
  assert.equal(ratioBucket(1), 2);
  assert.equal(ratioBucket(1.2), 3);
  assert.equal(ratioBucket(2), 4);
});

test('prognoza: kupuj, gdy podobne loty częściej drożały', () => {
  const p = priceForecast(file([500, 0.15, 0.55, 0.06]), [{ key: 'KTW-AGP', date: '2026-12-20', price: 150 }], '2026-11-22');
  assert.equal(p?.horizon, 7);
  assert.equal(p?.verdict, 'buy');
});

test('prognoza: krótszy horyzont, gdy dłuższy nie ma danych; brak, gdy wylot przed końcem okna', () => {
  const f = file(null, [300, 0.5, 0.1, -0.04]);
  const p = priceForecast(f, [{ key: 'KTW-AGP', date: '2026-12-20', price: 150 }], '2026-11-22');
  assert.equal(p?.horizon, 3);
  assert.equal(p?.verdict, 'wait');
  assert.equal(priceForecast(f, [{ key: 'KTW-AGP', date: '2026-11-24', price: 150 }], '2026-11-22'), null);
});
