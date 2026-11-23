/**
 * „Lecieć czy jechać?” — porównanie samolotu i pociągu od centrum do centrum dla kierunków, do których
 * z Krakowa i Katowic jeździ sensowny pociąg (shared/trains.ts). Czasy i ceny orientacyjne.
 *
 * Samolot: dojazd z centrum na lotnisko + 90 min przed odlotem (kontrola, boarding; tylko bagaż podręczny)
 * + lot (szacunek z odległości) + 15 min wyjście z samolotu + dojazd z lotniska do centrum.
 * Pociąg: z dworca w centrum na dworzec w centrum.
 */
import { flightMinutes } from './onsite.ts';
import { flightCo2Kg } from './travel-info.ts';
import type { TrainOption } from './trains.ts';

/** Dojazd z centrum na nasze lotniska: [minuty, zł] najtańszym sensownym środkiem (pociąg). */
export const HOME_TO_AIRPORT: Record<string, [number, number]> = { KRK: [20, 12], KTW: [55, 13] };
export const AIRPORT_BUFFER_MIN = 90;
export const DEPLANE_MIN = 15;
/** Emisja pociągu w Polsce i Europie Środkowej (kg CO₂ na pasażerokilometr, miks energetyczny z dużym udziałem węgla). */
export const TRAIN_KG_PER_KM = 0.035;

export interface Leg {
  /** Czas od centrum do centrum (min). */
  minutes: number;
  /** Koszt tam i z powrotem na osobę (zł; null = nie znamy). */
  cost: number | null;
  co2: number;
  parts: { label: string; minutes: number; pln: number | null }[];
}

export interface Comparison {
  flight: Leg;
  train: Leg;
  /** Kto wygrywa czasem i ceną. */
  faster: 'flight' | 'train' | 'tie';
  cheaper: 'flight' | 'train' | 'tie' | null;
  verdict: string;
}

export function compareTrip(o: {
  origin: 'KRK' | 'KTW';
  km: number;
  train: TrainOption;
  /** Lot tam i z powrotem na osobę (zł), null = brak lotów w danych. */
  flightReturn: number | null;
  /** Dojazd lotnisko → centrum w kierunku: [minuty, zł] (null = nie znamy). */
  transfer: [number, number | null] | null;
}): Comparison | null {
  const tr = o.origin === 'KRK' ? o.train.krk : o.train.ktw;
  if (!tr) return null;
  const [homeMin, homePln] = HOME_TO_AIRPORT[o.origin];
  const flyMin = flightMinutes(o.km);
  const [tMin, tPln] = o.transfer ?? [40, null];
  const parts: Leg['parts'] = [
    { label: `centrum → lotnisko ${o.origin}`, minutes: homeMin, pln: homePln },
    { label: 'na lotnisku przed odlotem', minutes: AIRPORT_BUFFER_MIN, pln: null },
    { label: 'lot', minutes: flyMin, pln: null },
    { label: 'wyjście z samolotu', minutes: DEPLANE_MIN, pln: null },
    { label: 'lotnisko → centrum', minutes: tMin, pln: tPln },
  ];
  const fMinutes = parts.reduce((a, p) => a + p.minutes, 0);
  const fCost = o.flightReturn == null ? null : Math.round(o.flightReturn + 2 * homePln + 2 * (tPln ?? 0));
  const flight: Leg = { minutes: fMinutes, cost: fCost, co2: 2 * flightCo2Kg(o.km), parts };
  // tory są dłuższe niż linia prosta (ok. 1,25 ×)
  const train: Leg = {
    minutes: tr[0],
    cost: 2 * tr[1],
    co2: Math.round(2 * o.km * 1.25 * TRAIN_KG_PER_KM),
    parts: [{ label: `pociąg do: ${o.train.station}`, minutes: tr[0], pln: tr[1] }],
  };
  const dt = train.minutes - flight.minutes;
  const faster = Math.abs(dt) <= 20 ? 'tie' : dt > 0 ? 'flight' : 'train';
  const cheaper = fCost == null ? null : Math.abs(fCost - train.cost!) <= 20 ? 'tie' : fCost < train.cost! ? 'flight' : 'train';
  const h = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  let verdict: string;
  if (faster === 'tie' && cheaper === 'flight') verdict = 'Podobny czas od centrum do centrum, samolot tańszy — ale pociąg nie ma limitów bagażu.';
  else if (faster === 'train' || faster === 'tie') verdict = 'Pociąg: tak samo szybko albo szybciej, bez kontroli bezpieczeństwa i limitów bagażu.';
  else if (cheaper === 'train' && dt <= 90) verdict = `Samolot oszczędza ok. ${h(dt)}, ale pociąg jest tańszy — wybierz pociąg, jeśli masz większy bagaż.`;
  else if (cheaper === 'flight' || cheaper === 'tie') verdict = `Samolot: szybszy o ok. ${h(dt)}${cheaper === 'flight' ? ' i tańszy' : ' za podobne pieniądze'}.`;
  else if (cheaper === 'train') verdict = `Samolot szybszy o ok. ${h(dt)}, pociąg tańszy o ok. ${Math.round(fCost! - train.cost!)} zł tam i z powrotem.`;
  else verdict = `Samolot szybszy o ok. ${h(dt)} — cenę lotu sprawdź w okazjach.`;
  return { flight, train, faster, cheaper, verdict };
}
