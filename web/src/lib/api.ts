/**
 * Dostęp do danych. Dwa tryby:
 * - serwer (npm run dev / npm start): zapytania do /api,
 * - statyczny (VITE_STATIC=1, hosting FTP): jeden plik data/lot-hunter.json wygenerowany
 *   przez GitHub Actions, a okazje liczy w przeglądarce ten sam silnik co serwer.
 */
import { findDeals, routeCalendar, type Dataset, type DealQuery, type Deal, type RouteCalendar } from '../../../shared/engine';
import { decodeStatic, type Meta, type ScanState, type StaticFile } from '../../../shared/static-data';
import { todayPL } from '../../../shared/dates';

export type { AirportRef, Deal, Leg, RouteCalendar } from '../../../shared/engine';
export type { DealHotel, HotelOffer } from '../../../shared/hotels';
export type { GeoAirport, Meta, ScanState } from '../../../shared/static-data';

export const STATIC = import.meta.env.VITE_STATIC === '1';

export interface Filters {
  origins: string[];
  tripType: 'return' | 'oneway';
  minNights: number;
  maxNights: number;
  month: string; // YYYY-MM lub ''
  countries: string[];
  maxPrice: number | null;
  weekendOnly: boolean;
  mixAirports: boolean;
  minDiscount: number;
  sort: 'score' | 'price' | 'date' | 'discount' | 'package' | 'combo';
}

type DealsResult = { deals: Deal[]; candidates: number; tookMs: number };

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Serwer odpowiedział kodem ${res.status}`);
  }
  return res.json();
}

const monthRange = (month: string) => {
  if (!month) return { dateFrom: undefined, dateTo: undefined };
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { dateFrom: `${month}-01`, dateTo: `${month}-${String(last).padStart(2, '0')}` };
};

export function dealsParams(f: Filters) {
  const p = new URLSearchParams();
  if (f.origins.length) p.set('origins', f.origins.join(','));
  p.set('tripType', f.tripType);
  if (f.tripType === 'return') {
    p.set('minNights', String(f.minNights));
    p.set('maxNights', String(f.maxNights));
    if (!f.mixAirports) p.set('mixAirports', '0');
  }
  const { dateFrom, dateTo } = monthRange(f.month);
  if (dateFrom && dateTo) {
    p.set('dateFrom', dateFrom);
    p.set('dateTo', dateTo);
  }
  if (f.countries.length) p.set('countries', f.countries.join(','));
  if (f.maxPrice) p.set('maxPrice', String(f.maxPrice));
  if (f.weekendOnly) p.set('weekendOnly', '1');
  p.set('minDiscount', String(f.minDiscount));
  p.set('sort', f.sort);
  return p;
}

/* ---------- tryb statyczny ---------- */

let staticData: Promise<{ meta: Meta; data: Dataset }> | null = null;

function loadStatic() {
  staticData ??= fetch(`${import.meta.env.BASE_URL}data/lot-hunter.json`, { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`Nie udało się wczytać danych (kod ${r.status})`);
      return r.json() as Promise<StaticFile>;
    })
    .then((file) => ({ meta: file.meta, data: decodeStatic(file, todayPL()) }))
    .catch((e) => {
      staticData = null; // pozwól spróbować ponownie
      throw e;
    });
  return staticData;
}

function toQuery(f: Filters, origins: string[]): DealQuery {
  const allowed = f.origins.filter((o) => origins.includes(o));
  const minNights = Math.min(30, Math.max(1, Math.round(f.minNights)));
  return {
    origins: allowed.length ? allowed : origins,
    tripType: f.tripType,
    minNights,
    maxNights: Math.max(minNights, Math.min(30, Math.round(f.maxNights))),
    ...monthRange(f.month),
    maxPrice: f.maxPrice || undefined,
    countries: f.countries.length ? f.countries : undefined,
    weekendOnly: f.weekendOnly,
    mixAirports: f.mixAirports,
    minDiscount: Math.min(90, Math.max(0, f.minDiscount)) / 100,
    perRoute: 3,
    sort: f.sort,
    limit: 120,
  };
}

/* ---------- API ---------- */

export const fetchMeta = (): Promise<Meta> =>
  STATIC ? loadStatic().then((s) => s.meta) : fetch('/api/meta').then((r) => json<Meta>(r));

export const fetchDeals = (f: Filters, signal?: AbortSignal): Promise<DealsResult> =>
  STATIC
    ? loadStatic().then(({ meta, data }) => {
        signal?.throwIfAborted();
        const t0 = performance.now();
        const r = findDeals(data, toQuery(f, meta.origins.map((o) => o.code)), todayPL());
        return { ...r, tookMs: Math.round(performance.now() - t0) };
      })
    : fetch(`/api/deals?${dealsParams(f)}`, { signal }).then((r) => json<DealsResult>(r));

export const fetchRoute = (o: string, d: string, back?: string): Promise<RouteCalendar> =>
  STATIC
    ? loadStatic().then(({ data }) => routeCalendar(data, o, d, back))
    : fetch(`/api/routes/${o}/${d}${back ? `?back=${back}` : ''}`).then((r) => json<RouteCalendar>(r));

export const startScan = () => fetch('/api/scan', { method: 'POST' }).then((r) => json<{ scan: ScanState }>(r));
export const fetchScan = () => fetch('/api/scan').then((r) => json<{ scan: ScanState }>(r));
