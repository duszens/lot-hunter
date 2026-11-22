/**
 * Powiadomienia o spadkach cen obserwowanych kierunków — bez serwera i bez konta.
 * Strona zapisuje listę kierunków i ostatnio znane ceny w pamięci podręcznej „lh-watch”, a service worker (public/sw.js)
 * porównuje je z data/history.json i pokazuje powiadomienie systemowe:
 * - w zainstalowanej aplikacji (Chrome, Edge) co kilka godzin w tle (Periodic Background Sync),
 * - w pozostałych przeglądarkach co 2 godziny, gdy karta z Lot Hunter jest otwarta w tle.
 */
import { fetchHistory } from './api';
import { getWatched } from './watch';

const FLAG = 'lot-hunter:notify';
const CACHE = 'lh-watch';
const ORIGINS = ['KTW', 'KRK'];
const key = () => new URL(`${import.meta.env.BASE_URL}watch-state.json`, location.href).href;

interface State {
  enabled: boolean;
  origins: string[];
  items: { code: string; city: string }[];
  seen: Record<string, number>;
}

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'caches' in window;
export const notifyEnabled = () => notifySupported() && Notification.permission === 'granted' && localStorage.getItem(FLAG) === '1';

async function readState(): Promise<State | null> {
  const res = await (await caches.open(CACHE)).match(key());
  return res ? res.json() : null;
}

/** Najtańszy lot w jedną stronę do kierunku (ostatni dzień w historii) — ta sama reguła co w service workerze. */
async function currentPrices(codes: string[]) {
  const h = await fetchHistory();
  const out: Record<string, number> = {};
  if (!h) return out;
  for (const code of codes) {
    let best: number | null = null;
    for (const o of ORIGINS) {
      const s = h.routes[`${o}-${code}`];
      const last = s ? [...s].reverse().find((x) => x != null) : null;
      if (last != null && (best == null || last < best)) best = last;
    }
    if (best != null) out[code] = best;
  }
  return out;
}

/** Zapisuje aktualną listę obserwowanych dla service workera (wywoływane po każdej zmianie listy). */
export async function syncWatchState() {
  if (!notifySupported()) return;
  const enabled = notifyEnabled();
  const prev = await readState().catch(() => null);
  const items = getWatched().map((w) => ({ code: w.code, city: w.city }));
  const seen = { ...(prev?.seen ?? {}) };
  // nowe kierunki: cena startowa = dzisiejsza (bez powiadomienia o „spadku” zaraz po dodaniu)
  const missing = items.map((i) => i.code).filter((c) => seen[c] == null);
  if (missing.length) Object.assign(seen, await currentPrices(missing));
  const state: State = { enabled, origins: ORIGINS, items, seen };
  await (await caches.open(CACHE)).put(key(), new Response(JSON.stringify(state), { headers: { 'content-type': 'application/json' } }));
}

async function registerPeriodic() {
  const reg = await navigator.serviceWorker.ready;
  const ps = (reg as ServiceWorkerRegistration & { periodicSync?: { register: (tag: string, o: { minInterval: number }) => Promise<void> } }).periodicSync;
  if (!ps) return false;
  try {
    const perm = await navigator.permissions.query({ name: 'periodic-background-sync' as PermissionName });
    if (perm.state !== 'granted') return false;
    await ps.register('lh-watch', { minInterval: 6 * 3600e3 });
    return true;
  } catch {
    return false;
  }
}

/** Włącza powiadomienia; zwraca, czy sprawdzanie w tle (bez otwartej karty) jest dostępne. */
export async function enableNotify(): Promise<{ ok: boolean; background: boolean }> {
  if (!notifySupported()) return { ok: false, background: false };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, background: false };
  localStorage.setItem(FLAG, '1');
  await syncWatchState();
  const background = await registerPeriodic();
  startTabChecks();
  return { ok: true, background };
}

export async function disableNotify() {
  localStorage.removeItem(FLAG);
  await syncWatchState();
  const reg = await navigator.serviceWorker.getRegistration();
  const ps = (reg as (ServiceWorkerRegistration & { periodicSync?: { unregister: (tag: string) => Promise<void> } }) | undefined)?.periodicSync;
  await ps?.unregister('lh-watch').catch(() => {});
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Karta otwarta w tle: co 2 godziny prosimy service workera o sprawdzenie cen. */
export function startTabChecks() {
  if (timer || !notifyEnabled()) return;
  timer = setInterval(() => {
    if (document.hidden && notifyEnabled()) navigator.serviceWorker.controller?.postMessage('lh-watch-check');
  }, 2 * 3600e3);
}
