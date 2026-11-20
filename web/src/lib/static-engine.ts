/**
 * Tryb statyczny: dane z data/lot-hunter.json i obliczenia wspólnym silnikiem (shared/engine.ts).
 * Uruchamiane w wątku w tle (engine.worker.ts); pierwszy argument każdej funkcji to adres strony
 * (worker nie zna adresu strony, tylko własny).
 */
import {
  buildCalendars,
  connectionsFor,
  findDeals,
  routeCalendar,
  weekendGrid,
  type Dataset,
} from '../../../shared/engine';
import { decodeFares, decodeStatic, type HubsFile, type Meta, type StaticFile } from '../../../shared/static-data';
import { todayPL } from '../../../shared/dates';
import { HOTEL_GEO } from '../../../shared/hotel-geo';
import type { HotelInfo } from '../../../shared/hotels';
import type { TripSettings } from '../../../shared/trip';
import { toQuery, type Filters } from './query';

let staticData: Promise<{ meta: Meta; data: Dataset }> | null = null;

function loadStatic(base: string) {
  staticData ??= fetch(new URL('data/lot-hunter.json', base), { cache: 'no-cache' })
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
 * Przesiadki: odcinki z lotnisk przesiadkowych i bilety z przesiadką są w osobnym pliku, pobieranym dopiero
 * przy pierwszym wyborze „Z przesiadką”. Trasy z przesiadką liczone raz i zapamiętywane w zbiorze danych.
 */
let hubsLoaded: Promise<void> | null = null;
function loadHubs(base: string, data: Dataset) {
  hubsLoaded ??= fetch(new URL('data/hubs.json', base), { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`Nie udało się wczytać przesiadek (kod ${r.status})`);
      return r.json() as Promise<HubsFile>;
    })
    .then((hubs) => {
      const today = todayPL();
      const all = buildCalendars([...[...data.calendars.values()].flatMap((m) => [...m.values()]), ...decodeFares(hubs)], today);
      const tickets = hubs.tickets ? buildCalendars(decodeFares(hubs, hubs.tickets), today) : undefined;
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

export const meta = (base: string) => loadStatic(base).then((s) => s.meta);

export async function deals(base: string, f: Filters, trip: TripSettings | undefined) {
  const { meta, data } = await loadStatic(base);
  if (f.tripType === 'connect') await loadHubs(base, data);
  const t0 = performance.now();
  const r = findDeals(data, toQuery(f, meta.origins.map((o) => o.code), trip), todayPL());
  return { ...r, tookMs: Math.round(performance.now() - t0) };
}

export async function weekends(base: string, f: Filters) {
  const { meta, data } = await loadStatic(base);
  const origins = meta.origins.map((o) => o.code);
  const allowed = f.origins.filter((o) => origins.includes(o));
  return weekendGrid(data, { origins: allowed.length ? allowed : origins, mixAirports: f.mixAirports, countries: f.countries }, todayPL());
}

export async function route(base: string, o: string, d: string, back?: string, backFrom?: string) {
  const { data } = await loadStatic(base);
  // trasa z przesiadką: kalendarz z pliku przesiadek
  if (!data.calendars.has(`${o}-${d}`)) await loadHubs(base, data);
  return routeCalendar(data, o, d, back, backFrom);
}

/** Hotele w mieście lotniska (z położeniem) — do trasy z lotniska do hotelu. */
export async function cityHotels(base: string, code: string): Promise<HotelInfo[]> {
  const { data } = await loadStatic(base);
  const geo = HOTEL_GEO[code];
  return (geo ? data.hotels?.cities[geo]?.hotels : undefined)?.filter((h) => h.lat != null && h.lon != null) ?? [];
}

/** Obserwowane kierunki: najtańszy wyjazd tam i z powrotem (2–7 nocy, najbliższe pół roku) dla każdego kodu. */
export async function cheapest(base: string, codes: string[], f: Filters, trip: TripSettings | undefined) {
  const { meta, data } = await loadStatic(base);
  const via = new Set((meta.viaDestinations ?? []).filter((d) => !d.from).map((d) => d.code));
  if (codes.some((c) => via.has(c))) await loadHubs(base, data);
  const out: Record<string, { price: number; total: number | null; id: string; out: string } | null> = {};
  for (const code of codes) {
    const q = toQuery({ ...f, dest: code, tripType: via.has(code) ? 'connect' : 'return', minNights: 2, maxNights: 7, month: '', period: '', out: '', back: '', minDiscount: -100, budget: null, allDates: true, perRoute: 400, limit: 400, sort: 'price' }, meta.origins.map((o) => o.code), trip);
    const best = findDeals(data, q, todayPL()).deals[0];
    out[code] = best ? { price: best.price, total: best.cost?.total ?? null, id: best.id, out: best.outbound.date } : null;
  }
  return out;
}

/** Aktualna wersja okazji o danym id (te same loty i daty) — do odświeżenia ceny w zapisanym planie. */
export async function dealById(base: string, id: string, f: Filters, trip: TripSettings | undefined) {
  const { meta, data } = await loadStatic(base);
  const [type, route, outDate, backDate] = id.split(':');
  const [o, rest] = route.split('-');
  const dest = rest.split('/')[0];
  if (type === 'connect') await loadHubs(base, data);
  const nights = backDate ? Math.round((Date.parse(backDate) - Date.parse(outDate)) / 864e5) : 1;
  const q = toQuery(
    { ...f, origins: [o], dest, tripType: type as Filters['tripType'], month: '', period: '', out: '', back: '', minNights: nights, maxNights: nights, minDiscount: -100, budget: null, maxPrice: null, countries: [], weekendOnly: false, mixAirports: true, from: outDate, to: outDate, allDates: true, perRoute: 400, limit: 400 },
    meta.origins.map((x) => x.code),
    trip,
  );
  return findDeals(data, q, todayPL()).deals.find((d) => d.id === id) ?? null;
}
