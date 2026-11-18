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

export const config = {
  port: num(process.env.PORT, 8787),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || resolve(ROOT, 'data/lot-hunter.db'),
  origins: (process.env.ORIGINS || 'KTW,KRK')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean),
  horizonDays: num(process.env.HORIZON_DAYS, 180),
  scanIntervalHours: num(process.env.SCAN_INTERVAL_HOURS, 6),
  currency: 'PLN',
  concurrency: 4,
  travelpayoutsToken: process.env.TRAVELPAYOUTS_TOKEN?.trim() || '',
  production: process.env.NODE_ENV === 'production',
};

/** Lotniska wylotu, które znamy z góry (dane uzupełniane też z API). */
export const HOME_AIRPORTS: Record<string, { name: string; city: string; lat: number; lon: number }> = {
  KTW: { name: 'Katowice-Pyrzowice', city: 'Katowice', lat: 50.4743, lon: 19.08 },
  KRK: { name: 'Kraków-Balice', city: 'Kraków', lat: 50.0777, lon: 19.7848 },
};
