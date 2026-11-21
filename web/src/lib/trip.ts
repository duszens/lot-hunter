import { useEffect, useMemo, useState } from 'react';
import { BAG_OPTIONS, HOME_CITIES, SPEND_OPTIONS, transferEstimate } from '../../../shared/trip';
import { parkingPerDay } from '../../../shared/home-access';
import type { GeoAirport, TripSettings } from './api';

export { BAG_OPTIONS, HOME_CITIES, SPEND_OPTIONS };

/** Ustawienia wyjazdu wybrane na stronie (zapamiętywane w przeglądarce). */
export interface TripPrefs {
  people: number;
  bag: (typeof BAG_OPTIONS)[number]['id'];
  /** id miasta z HOME_CITIES, 'custom' (własne kwoty) albo '' (bez dojazdu) */
  home: string;
  custom: Record<string, number>;
  /** Wydatki na miejscu (id z SPEND_OPTIONS). */
  spend: (typeof SPEND_OPTIONS)[number]['id'];
  /** Auto zostaje na parkingu przy lotnisku (koszt parkingu za czas wyjazdu). */
  car?: boolean;
}

const KEY = 'lot-hunter:trip';
const DEFAULT: TripPrefs = { people: 2, bag: 'none', home: '', custom: {}, spend: 'none' };

function load(): TripPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT, ...JSON.parse(raw) };
  } catch {
    // prywatne okno albo zablokowane dane strony — domyślne ustawienia
  }
  return DEFAULT;
}

/** Szacunek dojazdu z wybranego miasta do lotnisk wylotu (w jedną stronę, na osobę). */
export function transfers(prefs: TripPrefs, origins: GeoAirport[]) {
  const out: Record<string, { cost: number; minutes: number | null }> = {};
  if (prefs.home === 'custom') {
    for (const o of origins) out[o.code] = { cost: prefs.custom[o.code] ?? 0, minutes: null };
    return out;
  }
  const city = HOME_CITIES.find((c) => c.id === prefs.home);
  // bez wybranego miasta: dojazd na główne lotniska pomijamy, ale na okoliczne (Wrocław, Ostrawa, Rzeszów)
  // liczymy z Katowic — inaczej powrót do dalekiego lotniska wyglądałby na darmowy
  const from = city ?? HOME_CITIES[0];
  for (const o of origins) {
    if (!city && !o.extra) continue;
    const t = o.far ? farTransfer(from, o.far) : transferEstimate(from, o);
    if (t) out[o.code] = t;
  }
  return out;
}

const STATIONS = { krk: { lat: 50.067, lon: 19.947 }, ktw: { lat: 50.257, lon: 19.017 } };

/** Dalsze lotnisko: dojazd na dworzec w Krakowie albo Katowicach (bliższy), pociąg i przejazd z dworca na lotnisko. */
export function farTransfer(from: { lat: number; lon: number }, far: NonNullable<GeoAirport['far']>) {
  const opts = (['krk', 'ktw'] as const).flatMap((k) => {
    const train = far[k];
    if (!train) return [];
    const local = transferEstimate(from, STATIONS[k]);
    const near = local && local.minutes <= 30;
    return [{ k, cost: Math.round((train[1] + far.airportPln + (near ? 5 : (local?.cost ?? 0))) / 5) * 5, minutes: train[0] + far.airportMin + (near ? 20 : (local?.minutes ?? 0)) + 30 }];
  });
  return opts.sort((a, b) => a.cost + a.minutes / 6 - (b.cost + b.minutes / 6))[0] ?? null;
}

export function useTrip(origins: GeoAirport[] | undefined) {
  const [prefs, setPrefs] = useState<TripPrefs>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // bez zapamiętywania
    }
  }, [prefs]);
  const settings = useMemo<TripSettings>(() => {
    const t = transfers(prefs, origins ?? []);
    return {
      people: prefs.people,
      bagCost: BAG_OPTIONS.find((b) => b.id === prefs.bag)?.cost ?? 0,
      bag: prefs.bag,
      ...(prefs.car && prefs.home ? { parking: Object.fromEntries((origins ?? []).filter((o) => !o.far).map((o) => [o.code, parkingPerDay(o.code)])) } : {}),
      dailySpend: SPEND_OPTIONS.find((o) => o.id === prefs.spend)?.cost ?? 0,
      transfer: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.cost])),
    };
  }, [prefs, origins]);
  return { prefs, setPrefs, settings };
}
