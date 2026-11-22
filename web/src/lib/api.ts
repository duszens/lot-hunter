/**
 * Dostęp do danych. Dwa tryby:
 * - serwer (npm run dev / npm start): zapytania do /api,
 * - statyczny (VITE_STATIC=1, hosting FTP): jeden plik data/lot-hunter.json wygenerowany
 *   przez GitHub Actions, a okazje liczy w przeglądarce ten sam silnik co serwer.
 */
import type { DealQuery, Deal, RouteCalendar, WeekendGrid } from '../../../shared/engine';
import type { Meta, ScanState } from '../../../shared/static-data';
import type { TripSettings } from '../../../shared/trip';
import type { HistoryFile } from '../../../shared/route-history';

export type { AirportRef, Deal, LocalInfo, Leg, OnSite, RouteCalendar, SortKey, TripType, WeekendCell, WeekendGrid, Weather } from '../../../shared/engine';
export { SORT_KEYS } from '../../../shared/engine';
export type { DealHotel, HotelInfo, HotelOffer } from '../../../shared/hotels';
import type { HotelInfo } from '../../../shared/hotels';
export type { FxInfo, GeoAirport, Meta, ScanState } from '../../../shared/static-data';
export type { LongWeekend } from '../../../shared/holidays';
export type { TripSettings } from '../../../shared/trip';

export const STATIC = import.meta.env.VITE_STATIC === '1';

export { toQuery, upcomingPeriods, upcomingSchool, type Filters } from './query';
import { toQuery, type Filters } from './query';

type DealsResult = { deals: Deal[]; candidates: number; tookMs: number };

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Serwer odpowiedział kodem ${res.status}`);
  }
  return res.json();
}


export function dealsParams(q: DealQuery) {
  const p = new URLSearchParams();
  p.set('origins', q.origins.join(','));
  p.set('tripType', q.tripType);
  p.set('minNights', String(q.minNights));
  p.set('maxNights', String(q.maxNights));
  if (!q.mixAirports) p.set('mixAirports', '0');
  for (const k of ['dateFrom', 'dateTo', 'backFrom', 'backTo', 'dest'] as const) if (q[k]) p.set(k, q[k]!);
  if (q.countries?.length) p.set('countries', q.countries.join(','));
  if (q.maxPrice) p.set('maxPrice', String(q.maxPrice));
  if (q.weekendOnly) p.set('weekendOnly', '1');
  if (q.maxLeave != null) p.set('maxLeave', String(q.maxLeave));
  if (q.minTemp != null) p.set('minTemp', String(q.minTemp));
  if (q.minSea != null) p.set('minSea', String(q.minSea));
  if (q.minDaylight != null) p.set('minDaylight', String(q.minDaylight));
  if (q.maxFlightMin != null) p.set('maxFlight', String(q.maxFlightMin));
  if (q.budget) p.set('budget', String(q.budget));
  p.set('minDiscount', String(Math.round(q.minDiscount * 100)));
  p.set('perRoute', String(q.perRoute));
  if (q.allDates) p.set('allDates', '1');
  p.set('limit', String(q.limit));
  p.set('sort', q.sort);
  if (q.trip) {
    p.set('people', String(q.trip.people));
    p.set('bag', String(q.trip.bagCost));
    if (q.trip.dailySpend) p.set('spend', String(q.trip.dailySpend));
    for (const [k, v] of Object.entries(q.trip.transfer)) p.set(`t${k}`, String(v));
  }
  return p;
}

/* ---------- tryb statyczny: obliczenia w wątku w tle ---------- */

/**
 * Wczytanie danych (ok. 3 MB JSON) i liczenie okazji odbywa się w Web Workerze, więc strona nie zamiera
 * na czas obliczeń. Bez obsługi workerów (bardzo stare przeglądarki) liczymy w głównym wątku.
 */
type Engine = typeof import('./static-engine');
type Call = <K extends keyof Engine>(kind: K, ...args: Parameters<Engine[K]>) => Promise<Awaited<ReturnType<Engine[K]>>>;

const base = () => new URL(import.meta.env.BASE_URL, location.href).href;
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

const call: Call = (kind, ...args) => {
  if (typeof Worker === 'undefined') {
    return import('./static-engine').then((m) => (m[kind] as (...a: unknown[]) => unknown)(base(), ...args.slice(1))) as never;
  }
  if (!worker) {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; value?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.value);
      else p.reject(Object.assign(new Error(e.data.error ?? 'Błąd obliczeń'), { name: e.data.error === 'superseded' ? 'AbortError' : 'Error' }));
    };
  }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, kind, args: [base(), ...args.slice(1)] });
  }) as never;
};

/* ---------- API ---------- */

/** Okazje, które mają stronę udostępniania z podglądem (o/<slug>.html). */
export const sharedSlugs = new Set<string>();

export const fetchMeta = (): Promise<Meta> =>
  (STATIC ? call('meta', '') : fetch('/api/meta').then((r) => json<Meta>(r))).then((m) => {
    for (const s of m.shared ?? []) sharedSlugs.add(s);
    return m;
  });

export async function fetchDeals(f: Filters, trip: TripSettings | undefined, signal?: AbortSignal): Promise<DealsResult> {
  if (STATIC) {
    const r = await call('deals', '', f, trip);
    signal?.throwIfAborted();
    return r;
  }
  const meta = await fetchMeta();
  const q = toQuery(f, meta.origins.map((o) => o.code), trip);
  return fetch(`/api/deals?${dealsParams(q)}`, { signal }).then((r) => json<DealsResult>(r));
}

/** Kilka zapytań o okazje naraz (tylko wersja statyczna): po `limit` najlepszych dla każdego. */
export async function fetchDealsMany(fs: Filters[], limit = 4): Promise<Deal[][]> {
  if (!STATIC) return Promise.all(fs.map((f) => fetchDeals(f, undefined).then((r) => r.deals.slice(0, limit))));
  return call('dealsMany', '', fs, undefined, limit);
}

export async function fetchWeekends(f: Filters): Promise<WeekendGrid> {
  if (STATIC) return call('weekends', '', f);
  const p = new URLSearchParams({ origins: f.origins.join(','), mixAirports: f.mixAirports ? '1' : '0' });
  if (f.countries.length) p.set('countries', f.countries.join(','));
  return fetch(`/api/weekends?${p}`).then((r) => json<WeekendGrid>(r));
}

export const fetchRoute = (o: string, d: string, back?: string, backFrom?: string): Promise<RouteCalendar> =>
  STATIC
    ? call('route', '', o, d, back, backFrom)
    : fetch(`/api/routes/${o}/${d}?${new URLSearchParams({ ...(back ? { back } : {}), ...(backFrom ? { from: backFrom } : {}) })}`).then((r) =>
        json<RouteCalendar>(r),
      );

/** Najtańszy wyjazd do każdego z obserwowanych kierunków (tylko wersja statyczna). */
export async function fetchCheapest(codes: string[], f: Filters, trip: TripSettings | undefined) {
  if (!STATIC || !codes.length) return {};
  return call('cheapest', '', codes, f, trip);
}

/** Aktualna cena tych samych lotów (tylko wersja statyczna; null = lotów już nie ma w danych). */
export async function fetchDealById(id: string, f: Filters, trip: TripSettings | undefined): Promise<Deal | null> {
  if (!STATIC) return null;
  return call('dealById', '', id, f, trip);
}

/** Hotele w mieście lotniska (z położeniem) — do trasy z lotniska do hotelu. */
export async function fetchCityHotels(code: string): Promise<HotelInfo[]> {
  if (!STATIC) return [];
  return call('cityHotels', '', code);
}

/** Wycieczki po kilku miastach (tylko wersja statyczna). */
export const fetchTrips = (q: Parameters<Engine['trips']>[1]) => call('trips', '', q);
/** Wspólny kierunek dla osób z różnych lotnisk (tylko wersja statyczna). */
export const fetchMeetUp = (q: Parameters<Engine['meetUp']>[1]) => call('meetUp', '', q);
export type { Itinerary, MeetUp, ChainLeg } from '../../../shared/trips';
/** Jednodniowe wypady (tylko wersja statyczna). */
export const fetchDayTrips = (q: Parameters<Engine['dayTrips']>[1]) => call('dayTrips', '', q);
export type { DayTrip, DayLeg } from '../../../shared/daytrips';

/** Historia ceny tras (data/history.json) — wczytywana raz, w głównym wątku (mały plik). */
let historyFile: Promise<HistoryFile | null> | null = null;
export const fetchHistory = (): Promise<HistoryFile | null> =>
  (historyFile ??= STATIC
    ? fetch(new URL('data/history.json', base()), { cache: 'no-cache' })
        .then((r) => (r.ok ? (r.json() as Promise<HistoryFile>) : null))
        .catch(() => null)
    : Promise.resolve(null));

export const startScan = () => fetch('/api/scan', { method: 'POST' }).then((r) => json<{ scan: ScanState }>(r));
export const fetchScan = () => fetch('/api/scan').then((r) => json<{ scan: ScanState }>(r));
