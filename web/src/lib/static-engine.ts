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
import { chainIdeas, meetUp as meetUpCalc, multiCity, type ChainQuery, type MeetQuery } from '../../../shared/trips';
import { addDays } from '../../../shared/dates';
import { dayTrips as dayTripsCalc, type DayTripQuery } from '../../../shared/daytrips';
import { AIRPORT_FIX, cheapestTransit, transferOptions } from '../../../shared/airport-transfers';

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

/** Plik pomocniczy (far.json, pairs.json): kalendarze tras i ewentualnie ich typowe ceny. */
const side = new Map<string, Promise<{ cal: Dataset['calendars']; baselines: Map<string, number> }>>();
function loadSide(base: string, name: string) {
  let p = side.get(name);
  if (!p) {
    p = fetch(new URL(`data/${name}`, base), { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`Nie udało się wczytać danych (${name}, kod ${r.status})`);
        return r.json() as Promise<HubsFile & { baselines?: Record<string, number> }>;
      })
      .then((file) => ({ cal: buildCalendars(decodeFares(file), todayPL()), baselines: new Map(Object.entries(file.baselines ?? {})) }));
    p.catch(() => side.delete(name));
    side.set(name, p);
  }
  return p;
}

/**
 * Zbiór danych z lotami z dalszych lotnisk (Wiedeń, Budapeszt, Praga, Berlin), gdy są wybrane:
 * kalendarze i typowe ceny dołączone do głównych (bez zmiany głównego zbioru — przesiadki liczone są bez nich).
 */
async function withFar(base: string, meta: Meta, data: Dataset, origins: string[]): Promise<Dataset> {
  const far = new Set(meta.origins.filter((o) => o.far).map((o) => o.code));
  if (!origins.some((o) => far.has(o))) return data;
  const f = await loadSide(base, 'far.json');
  return {
    ...data,
    calendars: new Map([...data.calendars, ...f.cal]),
    baselines: new Map([...data.baselines, ...f.baselines]),
    connections: undefined,
  };
}

export async function deals(base: string, f: Filters, trip: TripSettings | undefined) {
  const { meta, data } = await loadStatic(base);
  if (f.tripType === 'connect') await loadHubs(base, data);
  const ds = f.tripType === 'connect' ? data : await withFar(base, meta, data, f.origins);
  const t0 = performance.now();
  const r = findDeals(ds, toQuery(f, meta.origins.map((o) => o.code), trip), todayPL());
  return { ...r, tookMs: Math.round(performance.now() - t0) };
}

/** Kilka zapytań o okazje naraz (np. terminy z planera urlopu) — jedno wywołanie, bez odrzucania starszych. */
export async function dealsMany(base: string, fs: Filters[], trip: TripSettings | undefined, limit = 4) {
  const out: Awaited<ReturnType<typeof deals>>['deals'][] = [];
  for (const f of fs) out.push((await deals(base, f, trip)).deals.slice(0, limit));
  return out;
}

/** Wycieczki po kilku miastach: gotowe propozycje (bez `stops`) albo trasy przez wybrane miasta. */
export async function trips(base: string, q: Omit<ChainQuery, 'from' | 'to'> & { from?: string; to?: string }) {
  const { meta, data } = await loadStatic(base);
  const pairs = await loadSide(base, 'pairs.json');
  const ds = await withFar(base, meta, data, q.origins);
  const today = todayPL();
  const from = q.from && q.from > today ? q.from : addDays(today, 1);
  const to = q.to ?? addDays(today, 92);
  const cities = [...new Set([...pairs.cal.keys()].flatMap((k) => k.split('-')))];
  if (!q.stops.length) {
    // gotowe pomysły: tylko miasta za granicą (krajowe przeloty typu Gdańsk dominowałyby listę)
    const abroad = new Map([...pairs.cal].filter(([k]) => k.split('-').every((c) => ds.airports.get(c)?.countryCode !== 'pl')));
    return { ideas: chainIdeas(ds.calendars, abroad, q.origins, from, to), results: [], cities };
  }
  return { ideas: [], results: multiCity(ds.calendars, pairs.cal, { ...q, from, to }), cities };
}

/** Wspólny kierunek dla osób z różnych lotnisk. */
export async function meetUp(base: string, q: Omit<MeetQuery, 'from' | 'to'> & { from?: string; to?: string }) {
  const { meta, data } = await loadStatic(base);
  const ds = await withFar(base, meta, data, q.groups.flat());
  const today = todayPL();
  const from = q.from && q.from > today ? q.from : addDays(today, 1);
  const to = q.to ?? addDays(today, 180);
  return meetUpCalc(ds.calendars, { ...q, from, to }, (c) => ds.airports.get(c)?.countryCode ?? '');
}

export async function weekends(base: string, f: Filters) {
  const { meta, data } = await loadStatic(base);
  const origins = meta.origins.map((o) => o.code);
  const allowed = f.origins.filter((o) => origins.includes(o));
  return weekendGrid(await withFar(base, meta, data, allowed), { origins: allowed.length ? allowed : origins, mixAirports: f.mixAirports, countries: f.countries }, todayPL());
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
  const farDs = await withFar(base, meta, data, f.origins);
  const out: Record<string, { price: number; total: number | null; id: string; out: string } | null> = {};
  for (const code of codes) {
    const q = toQuery({ ...f, dest: code, tripType: via.has(code) ? 'connect' : 'return', minNights: 2, maxNights: 7, month: '', period: '', out: '', back: '', minDiscount: -100, budget: null, allDates: true, perRoute: 400, limit: 400, sort: 'price' }, meta.origins.map((o) => o.code), trip);
    const best = findDeals(via.has(code) ? data : farDs, q, todayPL()).deals[0];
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
  const ds = type === 'connect' ? data : await withFar(base, meta, data, [o]);
  const nights = backDate ? Math.round((Date.parse(backDate) - Date.parse(outDate)) / 864e5) : 1;
  const q = toQuery(
    { ...f, origins: [o], dest, tripType: type as Filters['tripType'], month: '', period: '', out: '', back: '', minNights: nights, maxNights: nights, minDiscount: -100, budget: null, maxPrice: null, countries: [], weekendOnly: false, mixAirports: true, from: outDate, to: outDate, allDates: true, perRoute: 400, limit: 400 },
    meta.origins.map((x) => x.code),
    trip,
  );
  return findDeals(ds, q, todayPL()).deals.find((d) => d.id === id) ?? null;
}

/** Jednodniowe wypady (wylot rano, powrót wieczorem tego samego dnia). */
export async function dayTrips(base: string, q: Omit<DayTripQuery, 'from' | 'to'> & { from?: string; to?: string }) {
  const { meta, data } = await loadStatic(base);
  const ds = await withFar(base, meta, data, q.origins);
  const today = todayPL();
  const from = q.from && q.from > today ? q.from : addDays(today, 1);
  const to = q.to ?? addDays(today, 180);
  const transferOf = (code: string) => {
    const ap = ds.airports.get(code);
    if (!ap) return null;
    const o = cheapestTransit(transferOptions(code, { ...ap, lat: AIRPORT_FIX[code]?.[0] ?? ap.lat, lon: AIRPORT_FIX[code]?.[1] ?? ap.lon }, ds.fx));
    // taksówka na jednodniowy wypad to nie „najtańszy dojazd” — wtedy nie liczymy
    return o?.pln != null && o.mode !== 'taxi' ? Math.round(o.pln * 2) : null;
  };
  return dayTripsCalc(ds.calendars, ds.airports, { ...q, from, to }, transferOf);
}
