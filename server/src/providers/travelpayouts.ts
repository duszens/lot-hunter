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
  duration?: number;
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
async function fetchTickets(
  params: Record<string, string>,
  token = config.travelpayoutsToken,
  direct = true,
): Promise<TpTicket[]> {
  const out: TpTicket[] = [];
  for (let page = 1; page <= 3; page++) {
    const qs = new URLSearchParams({
      ...params,
      one_way: 'true',
      direct: String(direct),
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

/** Bilety z przesiadką: najwyżej tyle godzin podróży w jedną stronę i tyle km od lotniska wylotu. */
const CONN_MAX_HOURS = 14;
const CONN_MAX_KM = 4500;
const BLOCKED_COUNTRIES = new Set(['RU', 'BY']);

const kmBetween = (a: Airport | null, b: Airport | null) => {
  if (a?.lat == null || a.lon == null || b?.lat == null || b.lon == null) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * Bilety z jedną przesiadką u jednego przewoźnika lub w ramach jednej rezerwacji (np. LOT przez Warszawę,
 * Lufthansa przez Monachium) — do kierunków bez lotu bezpośredniego z naszych lotnisk. Jeden bilet: przewoźnik
 * odpowiada za przesiadkę, bagaż nadawany jest do celu. Na stronie razem z przesiadkami „zrób to sam”.
 */
export const travelpayoutsConn: FlightProvider = {
  id: 'tp-conn',
  label: 'Aviasales (bilety z przesiadką)',
  // Wyłączone (2026-11-19): Aviasales ma dla tych tras ceny tylko na 1–4 dni w pół roku, więc nie powstają z nich
  // okazje tam i z powrotem. Włączenie na próbę: TP_CONN=1.
  enabled: () => Boolean(config.travelpayoutsToken) && process.env.TP_CONN === '1',

  async scan(ctx) {
    await loadReference();
    const monthList = months(ctx.dateFrom, ctx.dateTo);
    const home = new Set(ctx.homeAirports);
    const homeCountries = new Set(ctx.homeAirports.map((c) => airportIndex?.get(c)?.country_code).filter(Boolean));
    const directCities = new Set([...ctx.directDests].map((c) => airportIndex?.get(c)?.city_code).filter(Boolean));
    const byRoute = new Map<string, Map<string, DailyFare>>();
    let errors = 0;
    let firstError: string | null = null;
    let skipped = 0;

    const collect = (t: TpTicket) => {
      if (!t.origin_airport || !t.destination_airport || !t.departure_at || !(t.price > 0)) return;
      if (t.transfers !== 1) return;
      const date = t.departure_at.slice(0, 10);
      if (date < ctx.dateFrom || date > ctx.dateTo) return;
      const [o, d] = [t.origin_airport, t.destination_airport];
      const far = home.has(o) ? d : o;
      if (!home.has(o) && !home.has(d)) return;
      const ap = airportIndex?.get(far);
      // bez lotów do/z Rosji i Białorusi (sankcje, zamknięta przestrzeń powietrzna, ostrzeżenia MSZ)
      if (ap && BLOCKED_COUNTRIES.has(ap.country_code)) return;
      // tylko kierunki bez lotu bezpośredniego (także do innego lotniska w tym samym mieście), poza Polską
      if (!ap || ctx.directDests.has(far) || directCities.has(ap.city_code) || homeCountries.has(ap.country_code)) return;
      const km = kmBetween(toAirport(o), toAirport(d));
      const minutes = t.duration_to ?? t.duration ?? null;
      if (km == null || km > CONN_MAX_KM || (minutes != null && minutes > CONN_MAX_HOURS * 60)) {
        skipped++;
        return;
      }
      const key = `${o}-${d}`;
      const route = byRoute.get(key) ?? new Map<string, DailyFare>();
      byRoute.set(key, route);
      const cur = route.get(date);
      if (cur && cur.price <= t.price) return;
      const dep = t.departure_at.slice(0, 19);
      // godzina przylotu (czas lokalny celu) z czasu podróży i stref czasowych
      let arr: string | null = null;
      const dAp = airportIndex?.get(d);
      if (minutes != null && dAp?.time_zone) {
        const arrUtc = new Date(Date.parse(t.departure_at) + minutes * 60e3);
        const parts = new Intl.DateTimeFormat('sv-SE', {
          timeZone: dAp.time_zone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        }).format(arrUtc);
        arr = parts.replace(' ', 'T');
      }
      route.set(date, {
        date,
        depTime: dep,
        arrTime: arr,
        price: t.price,
        currency: config.currency,
        carrier: airlineName(t.airline),
        flightNo: `${t.airline}${t.flight_number}`,
        deeplink: t.link ? `https://www.aviasales.com${t.link}` : null,
        stops: t.transfers,
      });
    };

    const query = (params: Record<string, string>) =>
      ctx
        .run(() => fetchTickets(params, config.travelpayoutsToken, false))
        .then((tickets) => tickets.forEach(collect))
        .catch((e) => {
          errors++;
          firstError ??= describe(e);
        })
        .finally(() => ctx.progress(0, 1));

    const origins = ctx.homeAirports;
    ctx.progress(origins.length * monthList.length * 2, 0);
    await Promise.all(
      origins.flatMap((h) =>
        monthList.flatMap((month) => [query({ origin: h, departure_at: month }), query({ destination: h, departure_at: month })]),
      ),
    );
    if (byRoute.size === 0 && errors > 0) throw new Error(`Travelpayouts (przesiadki): ${firstError}`);

    let saved = 0;
    for (const [key, dates] of byRoute) {
      const [o, d] = key.split('-');
      for (const code of [o, d]) {
        const ap = toAirport(code);
        if (ap) ctx.saveAirport(ap);
      }
      ctx.save({ origin: o, dest: d, fares: [...dates.values()] });
      saved++;
    }
    const dests = new Set([...byRoute.keys()].map((k) => k.split('-').find((c) => !home.has(c))));
    const carriers = new Set([...byRoute.values()].flatMap((m) => [...m.values()].map((f) => f.carrier)));
    ctx.log(
      `tp-conn: ${saved} tras do ${dests.size} kierunków, przewoźnicy: ${[...carriers].join(', ') || 'brak'}` +
        (skipped ? `; pominięte (za daleko lub za długo): ${skipped}` : ''),
    );
    if (errors) ctx.log(`tp-conn: ${errors} zapytań nieudanych (pierwszy błąd: ${firstError})`);
  },
};
