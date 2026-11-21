/**
 * Format pliku z danymi dla statycznej wersji strony (data/lot-hunter.json).
 * Generuje go `npm run export` (GitHub Actions), czyta przeglądarka.
 * Loty zapisane są jako krotki, żeby plik był mały.
 */
import { buildCalendars, type Airport, type Dataset, type Fare } from './engine.ts';
import { addDays, diffDays } from './dates.ts';
import { ryanairOneWayLink } from './links.ts';
import type { HotelData } from './hotels.ts';

export interface GeoAirport {
  code: string;
  name: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number | null;
  lon: number | null;
  /** Lotnisko wylotu spoza głównych (KTW, KRK) — na stronie do włączenia. */
  extra?: boolean;
  /** Kierunek: lotniska wylotu, z których są loty. */
  from?: string[];
  /** Kierunek z przesiadką: lotniska przesiadkowe. */
  via?: string[];
  /** Kierunek z biletem z przesiadką (jedna rezerwacja u przewoźnika). */
  ticket?: boolean;
  /**
   * Dalsze lotnisko wylotu (Wiedeń, Budapeszt, Praga, Berlin): dojazd pociągiem z Krakowa i Katowic
   * [minuty, cena od (zł)] plus dojazd z dworca na lotnisko. Loty z tych lotnisk są w data/far.json.
   */
  far?: { krk: [number, number] | null; ktw: [number, number] | null; station: string; airportMin: number; airportPln: number };
}

/** Okazja dnia (wybierana przy eksporcie, ta sama przez cały dzień). */
export interface DealOfDay {
  day: string;
  id: string;
  city: string;
  countryCode: string;
  origin: string;
  price: number;
  typical: number;
  discount: number;
  out: string;
  back: string | null;
  tmax: number | null;
  perPerson: number | null;
}

export interface ScanState {
  running: boolean;
  startedAt: string | null;
  total: number;
  done: number;
  lastError: string | null;
}

export interface Meta {
  origins: GeoAirport[];
  destinations: GeoAirport[];
  countries: { code: string; name: string }[];
  providers: {
    id: string;
    label: string;
    enabled: boolean;
    status: { ok: boolean; routes: number; error: string | null; at: string } | null;
  }[];
  fareCount: number;
  lastScan: { finishedAt: string; fares: number; routes: number } | null;
  scan: ScanState;
  horizonDays: number;
  /** Okazje z kartą udostępniania (o/<slug>.html) — slugi z shared/share.ts. */
  shared?: string[];
  /** Kursy walut w krajach docelowych (NBP) — klucz: kod kraju. */
  fx?: Record<string, FxInfo>;
  /** Ostatni pełny skan (hotele, odcinki przesiadek) — do pomijania zbędnych uruchomień w GitHub Actions. */
  fullScanAt?: string | null;
  /** Kierunki dostępne tylko z przesiadką (via = lotniska przesiadkowe); odcinki w pliku data/hubs.json. */
  viaDestinations?: GeoAirport[];
  /** Okazja dnia. */
  dealOfDay?: DealOfDay | null;
  /** Kanały RSS (plik → tytuł). */
  feeds?: { file: string; title: string }[];
  /** Lotniska z lotami między kierunkami (wycieczki po kilku miastach), plik data/pairs.json. */
  pairsAt?: string | null;
}

export interface FxInfo {
  currency: string;
  /** Ile złotych za 1 jednostkę (albo za `unit` jednostek, np. 100 HUF). */
  rate: number;
  unit: number;
  /** Zmiana siły złotego w rok: +0,08 = za złotówkę kupisz o 8% więcej niż rok temu. */
  change: number;
  /** Data kursu (YYYY-MM-DD). */
  date: string;
}

/** [nazwa, miasto, kraj, kod kraju, lat, lon, strefa czasowa] */
type AirportTuple = [string, string, string, string, number | null, number | null, (string | null)?];
/**
 * [data, cena, poprzednia cena, wylot, przylot, indeks dostawcy, przewoźnik, link (null = domyślny),
 *  najniższa widziana cena (null = równa obecnej lub brak), ile dni temu pierwsza obserwacja,
 *  liczba przesiadek (bilety z przesiadką)]
 */
type FareTuple = [
  string,
  number,
  number | null,
  string | null,
  string | null,
  number,
  string | null,
  string | null,
  (number | null)?,
  (number | null)?,
  (number | null)?,
];

export interface StaticFile {
  version: 1;
  generatedAt: string;
  meta: Meta;
  providers: string[];
  airports: Record<string, AirportTuple>;
  baselines: Record<string, number>;
  routes: Record<string, FareTuple[]>;
  hotels?: HotelData;
}

const defaultLink = (provider: string, o: string, d: string, date: string) =>
  provider.startsWith('ryanair') ? ryanairOneWayLink(o, d, date) : null;

/** Plik z odcinkami z/do lotnisk przesiadkowych (wczytywany dopiero przy wyborze „Z przesiadką”). */
export interface HubsFile {
  version: 1;
  generatedAt: string;
  providers: string[];
  routes: Record<string, FareTuple[]>;
  /** Bilety z przesiadką (jedna rezerwacja) z/do naszych lotnisk. */
  tickets?: Record<string, FareTuple[]>;
  /** Typowe ceny biletów z przesiadką (z historii). */
  ticketBaselines?: Record<string, number>;
}

/** Trasa należy do pliku głównego, gdy jeden z końców jest naszym lotniskiem; pozostałe to odcinki przesiadek. */
export const isHomeRoute = (key: string, origins: string[]) => key.split('-').some((c) => origins.includes(c));

/** Kalendarze → krotki (wspólna lista dostawców `providers` jest uzupełniana). */
export function encodeRoutes(calendars: Dataset['calendars'], providers: string[], keep: (key: string) => boolean = () => true) {
  const genDay = new Date().toISOString().slice(0, 10);
  const providerIdx = (p: string) => {
    const i = providers.indexOf(p);
    return i >= 0 ? i : providers.push(p) - 1;
  };
  const routes: Record<string, FareTuple[]> = {};
  for (const [key, days] of calendars) {
    if (!keep(key)) continue;
    const [o, d] = key.split('-');
    routes[key] = [...days.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((f) => {
        const t: FareTuple = [
          f.date,
          f.price,
          f.prevPrice,
          f.depTime,
          f.arrTime,
          providerIdx(f.provider),
          f.carrier,
          f.link === defaultLink(f.provider, o, d, f.date) ? null : f.link,
          f.minSeen != null && f.minSeen < f.price ? f.minSeen : null,
          f.firstSeen ? diffDays(f.firstSeen, genDay) : null,
        ];
        // liczba przesiadek tylko przy biletach z przesiadką (krótszy plik)
        if (f.stops) t[10] = f.stops;
        return t;
      });
  }
  return routes;
}

export function encodeStatic(data: Dataset, meta: Meta, keep: (key: string) => boolean = () => true): StaticFile {
  const providers: string[] = [];
  const routes = encodeRoutes(data.calendars, providers, keep);
  const airports: StaticFile['airports'] = {};
  for (const a of data.airports.values()) airports[a.code] = [a.name, a.city, a.country, a.countryCode, a.lat, a.lon, a.tz ?? null];
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    meta,
    providers,
    airports,
    baselines: Object.fromEntries([...data.baselines].map(([k, v]) => [k, Math.round(v * 100) / 100])),
    routes,
    hotels: data.hotels,
  };
}

export function decodeStatic(file: StaticFile, today: string): Dataset {
  const airports = new Map<string, Airport>(
    Object.entries(file.airports).map(([code, [name, city, country, countryCode, lat, lon, tz]]) => [
      code,
      { code, name, city, country, countryCode, lat, lon, tz: tz ?? null },
    ]),
  );
  return {
    airports,
    calendars: buildCalendars(decodeFares(file), today),
    baselines: new Map(Object.entries(file.baselines)),
    hotels: file.hotels,
    fx: file.meta.fx,
    homeAirports: file.meta.origins.map((o) => o.code),
  };
}

/** Loty z pliku (główny albo z odcinkami przesiadek). */
export function decodeFares(
  file: Pick<StaticFile, 'generatedAt' | 'providers' | 'routes'>,
  routes: Record<string, FareTuple[]> = file.routes,
): Fare[] {
  const fares: Fare[] = [];
  for (const [key, rows] of Object.entries(routes)) {
    const [origin, dest] = key.split('-');
    const genDay = file.generatedAt.slice(0, 10);
    for (const [date, price, prevPrice, depTime, arrTime, p, carrier, link, minSeen, ago, stops] of rows) {
      const provider = file.providers[p];
      fares.push({
        provider,
        origin,
        dest,
        date,
        price,
        prevPrice,
        depTime,
        arrTime,
        carrier,
        link: link ?? defaultLink(provider, origin, dest, date),
        minSeen: minSeen ?? price,
        firstSeen: ago == null ? null : addDays(genDay, -ago),
        ...(stops ? { stops } : {}),
      });
    }
  }
  return fares;
}
