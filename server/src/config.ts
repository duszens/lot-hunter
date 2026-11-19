import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');

try {
  process.loadEnvFile(resolve(ROOT, '.env'));
} catch {
  // brak pliku .env — używamy wartości domyślnych
}

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const list = (v: string) =>
  v
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

export const config = {
  port: num(process.env.PORT, 8787),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || resolve(ROOT, 'data/lot-hunter.db'),
  /** Wszystkie skanowane lotniska wylotu: główne + okoliczne (opcjonalne na stronie). */
  origins: list(process.env.ORIGINS || 'KTW,KRK,WRO,OSR,RZE'),
  /** Główne lotniska — domyślne na stronie; dla nich skanujemy hotele i robimy karty udostępniania. */
  homeOrigins: list(process.env.HOME_ORIGINS || 'KTW,KRK'),
  /**
   * Lotniska przesiadkowe (osobne bilety Ryanair). Strefa Schengen — bez kontroli paszportowej przy przesiadce.
   * Alicante, Charleroi i Bergamo dają razem ok. 80 kierunków bez lotu bezpośredniego z naszych lotnisk.
   */
  hubs: list(process.env.HUBS ?? 'ALC,CRL,BGY'),
  horizonDays: num(process.env.HORIZON_DAYS, 180),
  scanIntervalHours: num(process.env.SCAN_INTERVAL_HOURS, 6),
  currency: 'PLN',
  concurrency: 4,
  travelpayoutsToken: process.env.TRAVELPAYOUTS_TOKEN?.trim() || '',
  production: process.env.NODE_ENV === 'production',
};

/** Lotniska wylotu, które znamy z góry (dane uzupełniane też z API). */
export const HOME_AIRPORTS: Record<
  string,
  { name: string; city: string; lat: number; lon: number; country: string; countryCode: string; tz: string }
> = {
  KTW: { name: 'Katowice-Pyrzowice', city: 'Katowice', lat: 50.4743, lon: 19.08, country: 'Polska', countryCode: 'pl', tz: 'Europe/Warsaw' },
  KRK: { name: 'Kraków-Balice', city: 'Kraków', lat: 50.0777, lon: 19.7848, country: 'Polska', countryCode: 'pl', tz: 'Europe/Warsaw' },
  WRO: { name: 'Wrocław', city: 'Wrocław', lat: 51.1027, lon: 16.8858, country: 'Polska', countryCode: 'pl', tz: 'Europe/Warsaw' },
  OSR: { name: 'Ostrawa', city: 'Ostrawa', lat: 49.6963, lon: 18.1111, country: 'Czechy', countryCode: 'cz', tz: 'Europe/Prague' },
  RZE: { name: 'Rzeszów-Jasionka', city: 'Rzeszów', lat: 50.11, lon: 22.019, country: 'Polska', countryCode: 'pl', tz: 'Europe/Warsaw' },
};
