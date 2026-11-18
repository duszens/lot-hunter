/**
 * Travelpayouts / Aviasales Data API — darmowe po rejestracji (token).
 * Zwraca ceny z cache Aviasales dla wszystkich przewoźników (m.in. Wizz Air, LOT, Ryanair).
 * Dane są rzadsze niż kalendarz Ryanair (nie każdy dzień ma cenę), ale uzupełniają ofertę.
 * Dokumentacja: https://support.travelpayouts.com/hc/en-us/articles/203956163
 * Test tokenu: `npm run check:travelpayouts` (opis w docs/DOKUMENTACJA.md).
 */
import { config } from '../config.ts';
import { getJson, HttpError } from '../http.ts';
import type { Airport, DailyFare, FlightProvider } from './types.ts';

const API = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';

interface TpTicket {
  origin_airport: string;
  destination_airport: string;
  price: number;
  airline: string;
  flight_number: string | number;
  departure_at: string; // 2026-12-01T06:20:00+01:00
  transfers: number;
  duration_to?: number;
  link: string;
}

interface TpResponse {
  success: boolean;
  data: TpTicket[];
  currency: string;
  error?: string;
}

interface TpAirport {
  code: string;
  name: string | null;
  city_code: string;
  country_code: string;
  time_zone: string;
  coordinates: { lat: number; lon: number } | null;
  iata_type: string;
  flightable: boolean;
}

const AIRLINES: Record<string, string> = {
  W6: 'Wizz Air',
  W4: 'Wizz Air Malta',
  LO: 'LOT',
  FR: 'Ryanair',
  RK: 'Ryanair UK',
  U2: 'easyJet',
  LH: 'Lufthansa',
  OS: 'Austrian',
  LX: 'Swiss',
  SN: 'Brussels Airlines',
  TK: 'Turkish Airlines',
  PC: 'Pegasus',
  KL: 'KLM',
  AF: 'Air France',
  SK: 'SAS',
  EN: 'Air Dolomiti',
  BT: 'airBaltic',
  XQ: 'SunExpress',
  ENT: 'Enter Air',
  E4: 'Enter Air',
  FZ: 'flydubai',
  EK: 'Emirates',
};

const countryNames = new Intl.DisplayNames(['pl'], { type: 'region' });

let airportIndex: Map<string, TpAirport> | null = null;
let cityNames: Map<string, string> | null = null;

async function loadReference() {
  if (airportIndex && cityNames) return;
  const [airports, cities] = await Promise.all([
    getJson<TpAirport[]>('https://api.travelpayouts.com/data/en/airports.json'),
    getJson<{ code: string; name: string | null; name_translations?: Record<string, string> }[]>(
      'https://api.travelpayouts.com/data/en/cities.json',
    ),
  ]);
  airportIndex = new Map(airports.map((a) => [a.code, a]));
  cityNames = new Map(cities.map((c) => [c.code, c.name_translations?.pl || c.name || c.code]));
}

function toAirport(code: string): Airport | null {
  const a = airportIndex?.get(code);
  if (!a) return null;
  const city = cityNames?.get(a.city_code) ?? a.name ?? code;
  let country = a.country_code;
  try {
    country = countryNames.of(a.country_code) ?? a.country_code;
  } catch {}
  return {
    code,
    name: a.name ?? city,
    city,
    country,
    countryCode: a.country_code.toLowerCase(),
    lat: a.coordinates?.lat ?? null,
    lon: a.coordinates?.lon ?? null,
    tz: a.time_zone,
  };
}

function months(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  const end = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > end) break;
    out.push(key);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

const PAGE_SIZE = 1000;

/** Jedno zapytanie (z paginacją do 3 stron) do prices_for_dates. */
async function fetchTickets(params: Record<string, string>, token = config.travelpayoutsToken): Promise<TpTicket[]> {
  const out: TpTicket[] = [];
  for (let page = 1; page <= 3; page++) {
    const qs = new URLSearchParams({
      ...params,
      one_way: 'true',
      direct: 'true',
      sorting: 'price',
      unique: 'false',
      limit: String(PAGE_SIZE),
      page: String(page),
      currency: config.currency.toLowerCase(),
      market: 'pl',
      token,
    });
    const res = await getJson<TpResponse>(`${API}?${qs}`, { headers: { 'x-access-token': token }, retries: 2 });
    if (!res.success) throw new Error(res.error || 'Travelpayouts: odpowiedź bez success=true');
    const data = res.data ?? [];
    out.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return out;
}

const describe = (e: unknown) =>
  e instanceof HttpError && e.status === 401
    ? 'token odrzucony (401) — sprawdź TRAVELPAYOUTS_TOKEN w .env'
    : (e as Error).message;

/**
 * Szybki test tokenu i formatu odpowiedzi — używany przez `npm run check:travelpayouts`.
 * Sprawdza też, czy API przyjmuje zapytania tylko z lotniskiem docelowym (potrzebne do lotów powrotnych).
 */
export async function checkTravelpayouts(origin: string, month: string) {
  const outbound = await fetchTickets({ origin, departure_at: month });
  let inboundMode: 'destination-only' | 'per-route' = 'destination-only';
  let inbound: TpTicket[] = [];
  try {
    inbound = await fetchTickets({ destination: origin, departure_at: month });
  } catch {
    inboundMode = 'per-route';
  }
  return { outbound, inbound, inboundMode };
}

export const airlineName = (code: string) => AIRLINES[code] ?? code;

export const travelpayouts: FlightProvider = {
  id: 'travelpayouts',
  label: 'Aviasales (Travelpayouts)',
  enabled: () => Boolean(config.travelpayoutsToken),

  async scan(ctx) {
    await loadReference();
    const monthList = months(ctx.dateFrom, ctx.dateTo);
    // trasy: klucz "O-D" → mapa data → najtańszy bilet
    const byRoute = new Map<string, Map<string, DailyFare>>();
    let errors = 0;
    let firstError: string | null = null;

    const collect = (t: TpTicket) => {
      if (!t.origin_airport || !t.destination_airport || !t.departure_at || !(t.price > 0)) return;
      if (t.transfers > 0) return;
      const date = t.departure_at.slice(0, 10);
      if (date < ctx.dateFrom || date > ctx.dateTo) return;
      const key = `${t.origin_airport}-${t.destination_airport}`;
      const route = byRoute.get(key) ?? new Map<string, DailyFare>();
      byRoute.set(key, route);
      const cur = route.get(date);
      if (cur && cur.price <= t.price) return;
      route.set(date, {
        date,
        depTime: t.departure_at.slice(0, 19),
        arrTime: null,
        price: t.price,
        currency: config.currency,
        carrier: airlineName(t.airline),
        flightNo: `${t.airline}${t.flight_number}`,
        deeplink: t.link ? `https://www.aviasales.com${t.link}` : null,
      });
    };

    const query = (params: Record<string, string>) =>
      ctx
        .run(() => fetchTickets(params))
        .then((tickets) => tickets.forEach(collect))
        .catch((e) => {
          errors++;
          firstError ??= describe(e);
          throw e;
        })
        .finally(() => ctx.progress(0, 1));

    // 1) Wyloty: wszystkie kierunki z naszych lotnisk, miesiąc po miesiącu
    ctx.progress(ctx.origins.length * monthList.length, 0);
    await Promise.allSettled(
      ctx.origins.flatMap((home) => monthList.map((month) => query({ origin: home, departure_at: month }))),
    );
    if (byRoute.size === 0 && errors > 0) throw new Error(`Travelpayouts: ${firstError}`);

    // 2) Powroty: najpierw próbujemy "tylko lotnisko docelowe"; jeśli API tego nie przyjmie, pytamy trasa po trasie
    for (const home of ctx.origins) {
      const dests = [...byRoute.keys()].filter((k) => k.startsWith(`${home}-`)).map((k) => k.split('-')[1]);
      ctx.progress(1, 0);
      const probe = await query({ destination: home, departure_at: monthList[0] }).then(
        () => true,
        () => false,
      );
      if (probe) {
        ctx.progress(monthList.length - 1, 0);
        await Promise.allSettled(monthList.slice(1).map((month) => query({ destination: home, departure_at: month })));
      } else {
        ctx.log(`travelpayouts: zapytania tylko o lotnisko docelowe nieobsługiwane — pytam o ${dests.length} tras osobno`);
        ctx.progress(dests.length * monthList.length, 0);
        await Promise.allSettled(
          dests.flatMap((d) => monthList.map((month) => query({ origin: d, destination: home, departure_at: month }))),
        );
      }
    }

    let saved = 0;
    for (const [key, dates] of byRoute) {
      const [o, d] = key.split('-');
      // interesują nas tylko trasy z/do naszych lotnisk
      if (!ctx.origins.includes(o) && !ctx.origins.includes(d)) continue;
      for (const code of [o, d]) {
        const ap = toAirport(code);
        if (ap) ctx.saveAirport(ap);
      }
      ctx.save({ origin: o, dest: d, fares: [...dates.values()] });
      saved++;
    }
    const carriers = new Set([...byRoute.values()].flatMap((m) => [...m.values()].map((f) => f.carrier)));
    ctx.log(`travelpayouts: zapisano ${saved} kierunków, przewoźnicy: ${[...carriers].join(', ') || 'brak'}`);
    if (errors) ctx.log(`travelpayouts: ${errors} zapytań nieudanych (pierwszy błąd: ${firstError})`);
  },
};
