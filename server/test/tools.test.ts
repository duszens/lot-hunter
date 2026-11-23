import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compensation, distanceBand, type ClaimInput } from '../../shared/eu261.ts';
import { CARRIER_BAGS, bagFit, fitsDims } from '../../shared/cabin-bags.ts';
import { packingList } from '../../shared/packing.ts';
import { allTimeLows, recentRecords, weekDrops } from '../../shared/records.ts';
import { compareTrip } from '../../shared/train-vs-flight.ts';
import { TRAINS } from '../../shared/trains.ts';
import type { HistoryFile } from '../../shared/route-history.ts';

const base: ClaimInput = { problem: 'delay', km: 1200, from: 'pl', to: 'it', euCarrier: true, arrivalDelayMin: 200, cause: 'airline' };

test('EU261: przedziały odległości, lot w UE ponad 3500 km to stawka środkowa', () => {
  assert.equal(distanceBand(1500, 'pl', 'gb'), 0);
  assert.equal(distanceBand(1501, 'pl', 'gb'), 1);
  assert.equal(distanceBand(3900, 'pl', 'es'), 1); // Teneryfa
  assert.equal(distanceBand(3600, 'pl', 'ae'), 2);
});

test('EU261: opóźnienie — od 3 h pełna kwota, poniżej nic, nadzwyczajne okoliczności zwalniają', () => {
  assert.equal(compensation(base).amount, 250);
  assert.equal(compensation({ ...base, arrivalDelayMin: 170 }).amount, 0);
  assert.equal(compensation({ ...base, cause: 'extraordinary' }).amount, 0);
  assert.equal(compensation({ ...base, km: 2400, to: 'es' }).amount, 400);
  // ponad 3500 km poza UE, opóźnienie 3–4 h → połowa z 600
  const far = compensation({ ...base, km: 4000, to: 'ae', arrivalDelayMin: 200 });
  assert.equal(far.amount, 300);
  assert.ok(far.halved);
  assert.equal(compensation({ ...base, km: 4000, to: 'ae', arrivalDelayMin: 250 }).amount, 600);
});

test('EU261: zasięg — lot spoza UE przewoźnikiem spoza UE nie podlega, z Wielkiej Brytanii UK261 w funtach', () => {
  const r = compensation({ ...base, from: 'tr', to: 'pl', euCarrier: false, km: 1600 });
  assert.equal(r.covered, false);
  assert.equal(r.amount, 0);
  assert.equal(compensation({ ...base, from: 'tr', to: 'pl', euCarrier: true, km: 1600 }).amount, 400);
  const uk = compensation({ ...base, from: 'gb', to: 'pl', euCarrier: false, km: 1400 });
  assert.equal(uk.law, 'UK261');
  assert.equal(uk.currency, 'GBP');
  assert.equal(uk.amount, 220);
});

test('EU261: odwołanie — 14 dni wcześniej nic, krócej pełna kwota, dogodny lot zastępczy połowa', () => {
  const c: ClaimInput = { ...base, problem: 'cancel', arrivalDelayMin: Infinity };
  assert.equal(compensation({ ...c, notice: '14+' }).amount, 0);
  assert.equal(compensation({ ...c, notice: '<7' }).amount, 250);
  assert.equal(compensation({ ...c, notice: '<7', arrivalDelayMin: 90, rerouteEarlierMin: 0 }).amount, 0);
  assert.equal(compensation({ ...c, notice: '<7', arrivalDelayMin: 110, rerouteEarlierMin: 120 }).amount, 125);
  assert.equal(compensation({ ...c, notice: '7-13', arrivalDelayMin: 200, rerouteEarlierMin: 60 }).amount, 0);
  // odmowa wejścia: przyczyna bez znaczenia
  assert.equal(compensation({ ...base, problem: 'denied', arrivalDelayMin: Infinity, cause: 'extraordinary' }).amount, 250);
});

test('bagaż: torbę można obrócić, waga ma znaczenie', () => {
  assert.ok(fitsDims([20, 40, 30], [40, 30, 20]));
  assert.ok(!fitsDims([41, 30, 20], [40, 30, 20]));
  const ryanair = CARRIER_BAGS.find((c) => c.id === 'ryanair')!;
  const wizz = CARRIER_BAGS.find((c) => c.id === 'wizz')!;
  assert.equal(bagFit(ryanair, [40, 30, 20], 6), 'free');
  assert.equal(bagFit(ryanair, [55, 40, 20], 9), 'cabin');
  assert.equal(bagFit(ryanair, [55, 40, 20], 12), 'none');
  assert.equal(bagFit(wizz, [40, 30, 20], 11), 'none');
  assert.equal(bagFit(wizz, [50, 35, 22], 9), 'cabin');
});

test('pakowanie: plaża latem, ciepłe ubrania zimą, przejściówka w Wielkiej Brytanii', () => {
  const ids = (l: ReturnType<typeof packingList>) => l.groups.flatMap((g) => g.items.map((i) => i.id));
  const summer = packingList({ code: 'AGP', countryCode: 'es', month: 8, nights: 5, bag: 'cabin' });
  assert.ok(ids(summer).includes('swim'));
  assert.ok(ids(summer).includes('sunscreen'));
  assert.ok(!ids(summer).includes('coat'));
  const winter = packingList({ code: 'OSL', countryCode: 'no', month: 1, nights: 3, bag: 'none' });
  assert.ok(ids(winter).includes('coat'));
  assert.ok(winter.limits.some((l) => l.includes('100 ml')));
  const uk = packingList({ code: 'STN', countryCode: 'gb', month: 5, nights: 3, bag: 'cabin' });
  assert.ok(ids(uk).includes('adapter'));
});

test('rekordy: nowe minimum po kilku dniach, spadki w tydzień, najniższe w historii', () => {
  const h: HistoryFile = {
    version: 1,
    start: '2026-11-10',
    routes: {
      'KTW-AGP': [300, 290, 310, 295, 300, 280, 250, 230],
      'KRK-STN': [100, 100, 100, 100, 100, 100, 99, 99],
      'AGP-KTW': [200, 200, 200, 200, 210, 220, 230, 240],
    },
  };
  const r = recentRecords(h);
  assert.deepEqual(
    r.map((x) => [x.key, x.price, x.day, x.current]),
    [['KTW-AGP', 230, '2026-11-17', true]],
  );
  assert.equal(r[0].prevMin, 250);
  const drops = weekDrops(h);
  assert.equal(drops[0].key, 'KTW-AGP');
  assert.equal(allTimeLows(h, ['KTW', 'KRK'])[0].key, 'KRK-STN');
});

test('pociąg czy samolot: Wiedeń z Katowic — samolot nieco szybszy, pociąg tańszy', () => {
  const c = compareTrip({ origin: 'KTW', km: 300, train: TRAINS.VIE, flightReturn: 200, transfer: [20, 20] })!;
  assert.ok(c);
  // 55 + 90 + lot ~58 + 15 + 20 min
  assert.equal(c.flight.minutes, 55 + 90 + Math.round(35 + (300 / 800) * 60) + 15 + 20);
  assert.equal(c.train.cost, 200);
  assert.equal(c.flight.cost, 200 + 26 + 40);
  assert.equal(c.faster, 'flight');
  assert.equal(c.cheaper, 'train');
  assert.match(c.verdict, /22 min, ale pociąg jest tańszy/);
});
