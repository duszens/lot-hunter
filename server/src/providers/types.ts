export interface Airport {
  code: string;
  name: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number | null;
  lon: number | null;
  tz?: string | null;
}

/** Najtańszy lot danego dnia na danej trasie. */
export interface DailyFare {
  date: string; // YYYY-MM-DD (dzień wylotu, czas lokalny)
  depTime: string | null; // ISO lokalny, np. 2026-12-01T14:20:00
  arrTime: string | null;
  price: number;
  currency: string;
  carrier: string | null;
  flightNo: string | null;
  deeplink: string | null;
  /** Bilet z przesiadką u jednego przewoźnika (np. LOT przez Warszawę): liczba przesiadek. */
  stops?: number;
}

export interface RouteCalendar {
  origin: string;
  dest: string;
  fares: DailyFare[];
}

export interface ScanContext {
  origins: string[];
  /** Lotniska wylotu strony (KTW, KRK…) — źródło przesiadek pomija loty do nich i kierunki z lotem bezpośrednim. */
  homeAirports: string[];
  /** Kierunki, do których są loty bezpośrednie z lotnisk strony. */
  directDests: Set<string>;
  dateFrom: string;
  dateTo: string;
  currency: string;
  /** Zapisuje jedną trasę od razu po pobraniu. */
  save: (cal: RouteCalendar) => void;
  saveAirport: (a: Airport) => void;
  /** Kolejka z ograniczoną współbieżnością. */
  run: <T>(task: () => Promise<T>) => Promise<T>;
  progress: (deltaTotal: number, deltaDone: number) => void;
  log: (msg: string) => void;
}

export interface FlightProvider {
  id: string;
  label: string;
  enabled: () => boolean;
  scan: (ctx: ScanContext) => Promise<void>;
}
