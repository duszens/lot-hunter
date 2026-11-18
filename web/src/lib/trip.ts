import { useEffect, useMemo, useState } from 'react';
import { BAG_OPTIONS, HOME_CITIES, transferEstimate } from '../../../shared/trip';
import type { GeoAirport, TripSettings } from './api';

export { BAG_OPTIONS, HOME_CITIES };

/** Ustawienia wyjazdu wybrane na stronie (zapamiętywane w przeglądarce). */
export interface TripPrefs {
  people: number;
  bag: (typeof BAG_OPTIONS)[number]['id'];
  /** id miasta z HOME_CITIES, 'custom' (własne kwoty) albo '' (bez dojazdu) */
  home: string;
  custom: Record<string, number>;
}

const KEY = 'lot-hunter:trip';
const DEFAULT: TripPrefs = { people: 2, bag: 'none', home: '', custom: {} };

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
  if (!city) return out;
  for (const o of origins) {
    const t = transferEstimate(city, o);
    if (t) out[o.code] = t;
  }
  return out;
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
      transfer: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.cost])),
    };
  }, [prefs, origins]);
  return { prefs, setPrefs, settings };
}
