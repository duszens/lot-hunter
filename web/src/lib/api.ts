/**
 * Dostęp do danych. Dwa tryby:
 * - serwer (npm run dev / npm start): zapytania do /api,
 * - statyczny (VITE_STATIC=1, hosting FTP): jeden plik data/lot-hunter.json wygenerowany
 *   przez GitHub Actions, a okazje liczy w przeglądarce ten sam silnik co serwer.
 */
import {
  buildCalendars,
  connectionsFor,
  findDeals,
  routeCalendar,
  weekendGrid,
  type Dataset,
  type DealQuery,
  type Deal,
  type RouteCalendar,
  type SortKey,
  type TripType,
  type WeekendGrid,
} from '../../../shared/engine';
import { decodeFares, decodeStatic, type HubsFile, type Meta, type ScanState, type StaticFile } from '../../../shared/static-data';
import { addDays, todayPL } from '../../../shared/dates';
import { longWeekends, type LongWeekend } from '../../../shared/holidays';
import type { TripSettings } from '../../../shared/trip';

export type { AirportRef, Deal, LocalInfo, Leg, OnSite, RouteCalendar, SortKey, TripType, WeekendCell, WeekendGrid, Weather } from '../../../shared/engine';
export { SORT_KEYS } from '../../../shared/engine';
export type { DealHotel, HotelInfo, HotelOffer } from '../../../shared/hotels';
import type { HotelInfo } from '../../../shared/hotels';
import { HOTEL_GEO } from '../../../shared/hotel-geo';
export type { FxInfo, GeoAirport, Meta, ScanState } from '../../../shared/static-data';
export type { LongWeekend } from '../../../shared/holidays';
export type { TripSettings } from '../../../shared/trip';

export const STATIC = import.meta.env.VITE_STATIC === '1';

export interface Filters {
  origins: string[];
  tripType: TripType;
  minNights: number;
  maxNights: number;
  month: string; // YYYY-MM lub ''
  /** Długi weekend (id z longWeekends: "start_end") — zastępuje miesiąc i liczbę nocy. */
  period: string;
  countries: string[];
  /** Jeden kierunek (kod IATA) albo ''. */
  dest: string;
  maxPrice: number | null;
  weekendOnly: boolean;
  mixAirports: boolean;
  minDiscount: number;
  maxLeave: number | null;
  minTemp: number | null;
  /** Woda w morzu od (°C). */
  minSea: number | null;
  /** Dzień (wschód–zachód słońca) od (h). */
  minDaylight: number | null;
  /** Budżet na osobę: wszystko w cenie (zł). */
  budget: number | null;
  sort: SortKey;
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

/** Długie weekendy na najbliższe pół roku (liczone lokalnie z kalendarza świąt). */
export const upcomingPeriods = (horizonDays = 180): LongWeekend[] => {
  const today = todayPL();
  return longWeekends(addDays(today, 1), addDays(today, horizonDays)).filter((w) => w.start > today);
};

/**
 * Zapytanie do silnika: filtry ze strony + ustawienia wyjazdu.
 * Długi weekend: wylot dzień przed pierwszym dniem wolnym lub w pierwszy dzień, powrót w ostatni
 * albo przedostatni; wszystkie terminy (bez progu rabatu), najtańsze na górze.
 */
export function toQuery(f: Filters, origins: string[], trip?: TripSettings): DealQuery {
  const allowed = f.origins.filter((o) => origins.includes(o));
  const minNights = Math.min(30, Math.max(1, Math.round(f.minNights)));
  const period = f.period ? upcomingPeriods(400).find((w) => w.id === f.period) : undefined;
  const base: DealQuery = {
    origins: allowed.length ? allowed : origins,
    tripType: f.tripType,
    minNights,
    maxNights: Math.max(minNights, Math.min(30, Math.round(f.maxNights))),
    ...monthRange(f.month),
    maxPrice: f.maxPrice || undefined,
    countries: f.countries.length ? f.countries : undefined,
    dest: f.dest || undefined,
    weekendOnly: f.weekendOnly,
    mixAirports: f.mixAirports,
    // -100 = wszystkie ceny, także drożej niż zwykle (kalendarz weekendów, długie weekendy)
    // budżet: wszystkie terminy, które się w nim mieszczą (bez progu rabatu)
    minDiscount: f.budget ? -1 : Math.min(90, Math.max(-100, f.minDiscount)) / 100,
    maxLeave: f.maxLeave ?? undefined,
    minTemp: f.minTemp ?? undefined,
    minSea: f.minSea ?? undefined,
    minDaylight: f.minDaylight ?? undefined,
    budget: f.budget ?? undefined,
    perRoute: 3,
    sort: f.sort,
    limit: 120,
    trip,
  };
  if (!period || f.tripType === 'oneway') return base;
  return {
    ...base,
    dateFrom: addDays(period.start, -1),
    dateTo: period.start,
    backFrom: addDays(period.end, -1),
    backTo: period.end,
    minNights: Math.max(1, period.days - 3),
    maxNights: period.days,
    weekendOnly: false,
    minDiscount: -1,
    perRoute: 1,
  };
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
  if (q.budget) p.set('budget', String(q.budget));
  p.set('minDiscount', String(Math.round(q.minDiscount * 100)));
  p.set('perRoute', String(q.perRoute));
  p.set('sort', q.sort);
  if (q.trip) {
    p.set('people', String(q.trip.people));
    p.set('bag', String(q.trip.bagCost));
    if (q.trip.dailySpend) p.set('spend', String(q.trip.dailySpend));
    for (const [k, v] of Object.entries(q.trip.transfer)) p.set(`t${k}`, String(v));
  }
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

/**
 * Przesiadki: odcinki z lotnisk przesiadkowych są w osobnym pliku (ok. 200 KB), pobieranym dopiero przy
 * pierwszym wyborze „Z przesiadką”. Trasy z przesiadką liczone raz i zapamiętywane w zbiorze danych.
 */
let hubsLoaded: Promise<void> | null = null;
function loadHubs(data: Dataset) {
  hubsLoaded ??= fetch(`${import.meta.env.BASE_URL}data/hubs.json`, { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`Nie udało się wczytać przesiadek (kod ${r.status})`);
      return r.json() as Promise<HubsFile>;
    })
    .then((hubs) => {
      const today = todayPL();
      const all = buildCalendars([...[...data.calendars.values()].flatMap((m) => [...m.values()]), ...decodeFares(hubs)], today);
      const tickets = hubs.tickets ? buildCalendars(decodeFares(hubs, hubs.tickets), today) : undefined;
      // trasy z przesiadką liczymy na pełnych kalendarzach, wynik zostaje w głównym zbiorze danych
      data.connections = connectionsFor({
        ...data,
        calendars: all,
        tickets,
        ticketBaselines: hubs.ticketBaselines ? new Map(Object.entries(hubs.ticketBaselines)) : undefined,
        connections: undefined,
      });
    })
    .catch((e) => {
      hubsLoaded = null;
      throw e;
    });
  return hubsLoaded;
}

/* ---------- API ---------- */

/** Okazje, które mają stronę udostępniania z podglądem (o/<slug>.html). */
export const sharedSlugs = new Set<string>();

export const fetchMeta = (): Promise<Meta> =>
  (STATIC ? loadStatic().then((s) => s.meta) : fetch('/api/meta').then((r) => json<Meta>(r))).then((m) => {
    for (const s of m.shared ?? []) sharedSlugs.add(s);
    return m;
  });

export async function fetchDeals(f: Filters, trip: TripSettings | undefined, signal?: AbortSignal): Promise<DealsResult> {
  if (STATIC) {
    const { meta, data } = await loadStatic();
    if (f.tripType === 'connect') await loadHubs(data);
    signal?.throwIfAborted();
    const t0 = performance.now();
    const r = findDeals(data, toQuery(f, meta.origins.map((o) => o.code), trip), todayPL());
    return { ...r, tookMs: Math.round(performance.now() - t0) };
  }
  const meta = await fetchMeta();
  const q = toQuery(f, meta.origins.map((o) => o.code), trip);
  return fetch(`/api/deals?${dealsParams(q)}`, { signal }).then((r) => json<DealsResult>(r));
}

export async function fetchWeekends(f: Filters): Promise<WeekendGrid> {
  if (STATIC) {
    const { meta, data } = await loadStatic();
    const origins = meta.origins.map((o) => o.code);
    const allowed = f.origins.filter((o) => origins.includes(o));
    return weekendGrid(
      data,
      { origins: allowed.length ? allowed : origins, mixAirports: f.mixAirports, countries: f.countries },
      todayPL(),
    );
  }
  const p = new URLSearchParams({ origins: f.origins.join(','), mixAirports: f.mixAirports ? '1' : '0' });
  if (f.countries.length) p.set('countries', f.countries.join(','));
  return fetch(`/api/weekends?${p}`).then((r) => json<WeekendGrid>(r));
}

export const fetchRoute = (o: string, d: string, back?: string, backFrom?: string): Promise<RouteCalendar> =>
  STATIC
    ? loadStatic().then(async ({ data }) => {
        // trasa z przesiadką: kalendarz z pliku przesiadek
        if (!data.calendars.has(`${o}-${d}`)) await loadHubs(data);
        return routeCalendar(data, o, d, back, backFrom);
      })
    : fetch(`/api/routes/${o}/${d}?${new URLSearchParams({ ...(back ? { back } : {}), ...(backFrom ? { from: backFrom } : {}) })}`).then((r) =>
        json<RouteCalendar>(r),
      );

/** Hotele w mieście lotniska (z położeniem) — do trasy z lotniska do hotelu. */
export async function fetchCityHotels(code: string): Promise<HotelInfo[]> {
  if (!STATIC) return [];
  const { data } = await loadStatic();
  const geo = HOTEL_GEO[code];
  return (geo ? data.hotels?.cities[geo]?.hotels : undefined)?.filter((h) => h.lat != null && h.lon != null) ?? [];
}

export const startScan = () => fetch('/api/scan', { method: 'POST' }).then((r) => json<{ scan: ScanState }>(r));
export const fetchScan = () => fetch('/api/scan').then((r) => json<{ scan: ScanState }>(r));
