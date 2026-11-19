/**
 * Ceny hoteli z Xotelo (darmowe, bez klucza): lista hoteli w mieście (TripAdvisor)
 * i ceny za noc na konkretny termin z Booking.com, Agoda, Trip.com i innych.
 *
 * Dla każdej okazji lotniczej (domyślne filtry strony) bierzemy termin pobytu
 * i pobieramy ceny kilku dobrze ocenianych hoteli. Wyniki trzymamy w bazie:
 * listy hoteli 7 dni, ceny 20 godzin — kolejne skany pobierają tylko nowe terminy.
 */
import { db } from '../db.ts';
import { getJson, HttpError } from '../http.ts';
import { HOTEL_GEO } from '../../../shared/hotel-geo.ts';
import { median, stayKey, type CityHotels, type HotelData, type HotelInfo, type StayRate } from '../../../shared/hotels.ts';

const API = 'https://data.xotelo.com/api';
const HOTELS_PER_CITY = 3;
const LIST_TTL_MS = 7 * 864e5;
const RATE_TTL_MS = 20 * 3600e3;
// Xotelo odpowiada w 3–8 s, ale równoległe zapytania nie spowalniają się nawzajem
const MAX_CALLS = Number(process.env.HOTEL_MAX_CALLS) || 400;
const WORKERS = 6;

db.exec(`
  CREATE TABLE IF NOT EXISTS hotel_lists (
    geo TEXT PRIMARY KEY,
    hotels TEXT NOT NULL,          -- JSON HotelInfo[]
    fetched_at TEXT NOT NULL
  );
  -- najniższa cena za noc (EUR) danego hotelu na dany termin; NULL = brak wolnych pokoi
  CREATE TABLE IF NOT EXISTS hotel_rates (
    hotel_key TEXT NOT NULL,
    chk_in TEXT NOT NULL,
    chk_out TEXT NOT NULL,
    rate_eur REAL,
    provider TEXT,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (hotel_key, chk_in, chk_out)
  );
  CREATE TABLE IF NOT EXISTS fx (
    code TEXT PRIMARY KEY,
    rate REAL NOT NULL,            -- ile PLN za 1 jednostkę
    fetched_at TEXT NOT NULL
  );
`);

interface ListResponse {
  result: {
    list: {
      name: string;
      key: string;
      accommodation_type: string;
      review_summary?: { rating?: number; count?: number };
      geo?: { latitude?: number; longitude?: number };
    }[];
  } | null;
}

interface RatesResponse {
  error: { message: string } | null;
  result: { rates: { code: string; name: string; rate: number | null }[] } | null;
}

const GOOD_TYPES = new Set(['Hotel', 'Bed and Breakfast', 'Guest house', 'Inn', 'Hostel']);

async function cityHotels(geo: string): Promise<HotelInfo[]> {
  const row = db.prepare('SELECT hotels, fetched_at FROM hotel_lists WHERE geo = ?').get(geo) as
    | { hotels: string; fetched_at: string }
    | undefined;
  if (row && Date.now() - Date.parse(row.fetched_at) < LIST_TTL_MS) {
    const cached = JSON.parse(row.hotels) as HotelInfo[];
    // listy zapisane przed dodaniem współrzędnych (trasa z lotniska do hotelu) pobieramy jeszcze raz
    if (cached.every((h) => h.lat != null)) return cached;
  }

  const data = await getJson<ListResponse>(`${API}/list?location_key=${geo}&limit=30&sort=best_value`, { retries: 2 });
  const all = (data.result?.list ?? []).map((h) => ({
    key: h.key,
    name: h.name,
    type: h.accommodation_type,
    rating: h.review_summary?.rating ?? null,
    reviews: h.review_summary?.count ?? null,
    lat: h.geo?.latitude != null ? Math.round(h.geo.latitude * 1e5) / 1e5 : null,
    lon: h.geo?.longitude != null ? Math.round(h.geo.longitude * 1e5) / 1e5 : null,
  }));
  // dobrze oceniane, z wieloma opiniami; kolejność Xotelo "best_value" (stosunek jakości do ceny)
  let picked = all.filter((h) => GOOD_TYPES.has(h.type) && (h.rating ?? 0) >= 4.2 && (h.reviews ?? 0) >= 150);
  if (picked.length < HOTELS_PER_CITY) picked = all.filter((h) => (h.rating ?? 0) >= 4);
  picked = picked.slice(0, HOTELS_PER_CITY);
  if (picked.length) {
    db.prepare('INSERT OR REPLACE INTO hotel_lists (geo, hotels, fetched_at) VALUES (?, ?, ?)').run(
      geo,
      JSON.stringify(picked),
      new Date().toISOString(),
    );
  }
  return picked;
}

async function fetchRate(hotelKey: string, chkIn: string, chkOut: string) {
  const data = await getJson<RatesResponse>(
    `${API}/rates?hotel_key=${hotelKey}&chk_in=${chkIn}&chk_out=${chkOut}&currency=EUR`,
    { retries: 2 },
  );
  if (data.error) throw new Error(data.error.message);
  const best = (data.result?.rates ?? [])
    .filter((r) => typeof r.rate === 'number' && r.rate > 0)
    .sort((a, b) => a.rate! - b.rate!)[0];
  db.prepare(
    'INSERT OR REPLACE INTO hotel_rates (hotel_key, chk_in, chk_out, rate_eur, provider, fetched_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(hotelKey, chkIn, chkOut, best?.rate ?? null, best?.name ?? null, new Date().toISOString());
}

/** Kurs EUR/PLN z NBP (tabela A), odświeżany raz dziennie. */
async function eurPln(): Promise<number> {
  const row = db.prepare("SELECT rate, fetched_at FROM fx WHERE code = 'EUR'").get() as
    | { rate: number; fetched_at: string }
    | undefined;
  if (row && Date.now() - Date.parse(row.fetched_at) < 24 * 3600e3) return row.rate;
  try {
    const d = await getJson<{ rates: { mid: number }[] }>('https://api.nbp.pl/api/exchangerates/rates/a/eur/?format=json');
    const rate = d.rates[0].mid;
    db.prepare("INSERT OR REPLACE INTO fx (code, rate, fetched_at) VALUES ('EUR', ?, ?)").run(rate, new Date().toISOString());
    return rate;
  } catch {
    return row?.rate ?? 4.3;
  }
}

export interface StayRequest {
  dest: string;
  checkIn: string;
  checkOut: string;
}

/**
 * Pobiera ceny hoteli dla terminów pobytu (w kolejności ważności, z limitem zapytań).
 * Błędy pojedynczych zapytań nie przerywają skanu.
 */
export async function scanHotels(stays: StayRequest[], log: (m: string) => void) {
  await eurPln();
  let calls = 0;
  let errors = 0;
  const t0 = Date.now();
  const seen = new Set<string>();
  const listCache = new Map<string, HotelInfo[]>();
  const fresh = db.prepare('SELECT fetched_at FROM hotel_rates WHERE hotel_key = ? AND chk_in = ? AND chk_out = ?');

  const queue: (() => Promise<void>)[] = [];
  for (const s of stays) {
    const geo = HOTEL_GEO[s.dest];
    if (!geo) continue;
    const k = `${geo}|${stayKey(s.checkIn, s.checkOut)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    queue.push(async () => {
      let hotels = listCache.get(geo);
      if (!hotels) {
        hotels = await cityHotels(geo);
        listCache.set(geo, hotels);
      }
      for (const h of hotels) {
        const r = fresh.get(h.key, s.checkIn, s.checkOut) as { fetched_at: string } | undefined;
        if (r && Date.now() - Date.parse(r.fetched_at) < RATE_TTL_MS) continue;
        if (calls >= MAX_CALLS) return;
        calls++;
        await fetchRate(h.key, s.checkIn, s.checkOut);
      }
    });
  }

  // kilka równoległych wątków; po serii błędów (np. limit zapytań) przerywamy, zostają dane z bazy
  let i = 0;
  const worker = async () => {
    while (i < queue.length && calls < MAX_CALLS && errors < 15) {
      const task = queue[i++];
      try {
        await task();
      } catch (e) {
        errors++;
        if (e instanceof HttpError && e.status === 429) errors += 5;
      }
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  log(
    `${errors >= 15 ? '✖' : '✔'} Hotele: ${seen.size} terminów, ${calls} zapytań o ceny, ` +
      `${errors} błędów w ${((Date.now() - t0) / 1000).toFixed(0)} s`,
  );
}

/** Dane hoteli do silnika okazji (ceny w PLN), tylko przyszłe terminy. */
export function loadHotelData(today: string): HotelData | undefined {
  const fx = db.prepare("SELECT rate FROM fx WHERE code = 'EUR'").get() as { rate: number } | undefined;
  const lists = db.prepare('SELECT geo, hotels, fetched_at FROM hotel_lists').all() as {
    geo: string;
    hotels: string;
    fetched_at: string;
  }[];
  if (!fx || !lists.length) return undefined;
  const rates = db
    .prepare('SELECT hotel_key, chk_in, chk_out, rate_eur, provider FROM hotel_rates WHERE chk_in > ?')
    .all(today) as { hotel_key: string; chk_in: string; chk_out: string; rate_eur: number | null; provider: string | null }[];
  const byHotel = new Map<string, typeof rates>();
  for (const r of rates) {
    const arr = byHotel.get(r.hotel_key) ?? [];
    arr.push(r);
    byHotel.set(r.hotel_key, arr);
  }

  const cities: HotelData['cities'] = {};
  for (const l of lists) {
    const hotels = JSON.parse(l.hotels) as HotelInfo[];
    const stays: CityHotels['stays'] = {};
    hotels.forEach((h, idx) => {
      for (const r of byHotel.get(h.key) ?? []) {
        const k = stayKey(r.chk_in, r.chk_out);
        const pln = r.rate_eur == null ? null : Math.round(r.rate_eur * fx.rate);
        (stays[k] ??= []).push([idx, pln, r.provider] satisfies StayRate);
      }
    });
    const priced = Object.entries(stays).filter(([, rs]) => rs.some((r) => r[1] != null));
    const cheapest = priced.map(([, rs]) => Math.min(...rs.flatMap((r) => (r[1] == null ? [] : [r[1]]))));
    const months = new Set(priced.map(([k]) => k.slice(0, 7))).size;
    cities[l.geo] = {
      hotels,
      stays,
      typicalNightly: cheapest.length ? Math.round(median(cheapest)) : null,
      samples: cheapest.length,
      months,
    };
  }
  return { updatedAt: new Date().toISOString(), cities };
}
