/**
 * Obserwowane kierunki (w przeglądarce): przy każdej wizycie pokazujemy najtańszy wyjazd i zmianę ceny
 * od poprzedniej wizyty. Działa bez serwera — namiastka powiadomień.
 */
import { useSyncExternalStore } from 'react';

export interface Watched {
  code: string;
  city: string;
  countryCode: string;
  added: string;
  /** Cena pokazana przy poprzedniej wizycie (zł, loty tam i z powrotem). */
  lastPrice: number | null;
  /** Cena z wizyty wcześniejszej — do pokazania zmiany. */
  prevPrice: number | null;
  /** Kiedy ostatnio odświeżono lastPrice (ISO) — zmianę liczymy tylko między wizytami, nie przy każdym renderze. */
  checked: string | null;
}

const KEY = 'lot-hunter:watch';
const listeners = new Set<() => void>();
let cache: Watched[] | null = null;

function read(): Watched[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    cache = Array.isArray(v) ? v : [];
  } catch {
    cache = [];
  }
  return cache!;
}

function write(list: Watched[]) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // bez zapisu
  }
  listeners.forEach((l) => l());
}

export const getWatched = read;

export function toggleWatch(d: { code: string; city: string; countryCode: string }) {
  const list = read();
  write(list.some((w) => w.code === d.code) ? list.filter((w) => w.code !== d.code) : [...list, { ...d, added: new Date().toISOString(), lastPrice: null, prevPrice: null, checked: null }]);
}

/** Zapisuje ceny z tej wizyty: poprzednia „ostatnia” cena staje się „wcześniejszą”, jeśli minęło ≥ 30 min. */
export function recordPrices(prices: Record<string, number | null>) {
  const now = Date.now();
  write(
    read().map((w) => {
      if (!(w.code in prices)) return w;
      const p = prices[w.code];
      const fresh = !w.checked || now - Date.parse(w.checked) > 30 * 60_000;
      return fresh ? { ...w, prevPrice: w.lastPrice, lastPrice: p, checked: new Date(now).toISOString() } : { ...w, lastPrice: p };
    }),
  );
}

export function useWatched(): Watched[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY) {
          cache = null;
          cb();
        }
      };
      addEventListener('storage', onStorage);
      return () => {
        listeners.delete(cb);
        removeEventListener('storage', onStorage);
      };
    },
    read,
    () => [],
  );
}
