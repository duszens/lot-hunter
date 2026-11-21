/**
 * Ryanair — publiczne (nieoficjalne) endpointy używane przez ryanair.com.
 * Bez klucza API. Dla każdej trasy pobieramy kalendarz najtańszych cen dzień po dniu,
 * w obu kierunkach, co pozwala składać dowolne kombinacje wylot/powrót.
 */
import { getJson } from '../http.ts';
import { chunkRange } from '../dates.ts';
import type { Airport, DailyFare, FlightProvider } from './types.ts';
import { ryanairOneWayLink } from '../../../shared/links.ts';
import { config } from '../config.ts';

const ROUTES_URL = (iata: string) => `https://www.ryanair.com/api/views/locate/searchWidget/routes/pl/airport/${iata}`;
const CALENDAR_URL = (o: string, d: string, from: string, to: string, cur: string) =>
  `https://www.ryanair.com/api/farfnd/v4/oneWayFares/${o}/${d}/cheapestPerDay?outboundDateFrom=${from}&outboundDateTo=${to}&currency=${cur}`;

export { ryanairOneWayLink, ryanairReturnLink } from '../../../shared/links.ts';

interface RouteRow {
  operator: string;
  connectingAirport?: unknown;
  arrivalAirport: {
    code: string;
    name: string;
    city: { name: string };
    country: { code: string; name: string };
    coordinates: { latitude: number; longitude: number };
    timeZone: string;
  };
}

interface CalendarResponse {
  outbound: {
    fares: {
      day: string;
      departureDate: string | null;
      arrivalDate: string | null;
      price: { value: number; currencyCode: string } | null;
      soldOut: boolean;
      unavailable: boolean;
    }[];
  };
}

async function fetchCalendar(o: string, d: string, from: string, to: string, cur: string): Promise<DailyFare[]> {
  const out: DailyFare[] = [];
  // API przyjmuje dłuższe zakresy, ale kawałki po ~3 mies. są bezpieczne i szybkie
  for (const [a, b] of chunkRange(from, to, 92)) {
    const data = await getJson<CalendarResponse>(CALENDAR_URL(o, d, a, b, cur));
    for (const f of data.outbound?.fares ?? []) {
      if (!f.price || f.unavailable || f.soldOut) continue;
      out.push({
        date: f.day,
        depTime: f.departureDate,
        arrTime: f.arrivalDate,
        price: f.price.value,
        currency: f.price.currencyCode,
        carrier: 'Ryanair',
        flightNo: null,
        deeplink: ryanairOneWayLink(o, d, f.day),
      });
    }
  }
  return out;
}

export const ryanair: FlightProvider = {
  id: 'ryanair',
  label: 'Ryanair',
  enabled: () => true,
  scan: (ctx) => scanFrom(ctx, ctx.origins, () => true),
};

/**
 * Drugie odcinki przesiadek: z lotnisk przesiadkowych (np. Alicante) do kierunków, do których nie ma lotu
 * bezpośredniego z naszych lotnisk — w obie strony. Osobny dostawca, bo skanowany rzadziej (co 6 h):
 * jego ceny nie są usuwane przez częstszy skan zwykłych tras.
 */
export const ryanairHubs: FlightProvider = {
  id: 'ryanair-hubs',
  label: 'Ryanair (przesiadki)',
  enabled: () => config.hubs.length > 0 && process.env.SKIP_HUBS !== '1',
  scan: (ctx) =>
    scanFrom(ctx, config.hubs, (dest) => !ctx.homeAirports.includes(dest) && !ctx.directDests.has(dest)),
};

/**
 * Dalsze lotniska wylotu (Wiedeń, Budapeszt, Praga, Berlin) — dojazd pociągiem, więcej tanich lotów.
 * Skanowane raz na dobę (scanner.ts, DAILY), w obie strony.
 */
export const ryanairFar: FlightProvider = {
  id: 'ryanair-far',
  label: 'Ryanair (Wiedeń, Budapeszt, Praga, Berlin)',
  enabled: () => config.farOrigins.length > 0,
  scan: (ctx) =>
    scanFrom(ctx, config.farOrigins, (dest) => !ctx.homeAirports.includes(dest) && !config.farOrigins.includes(dest)),
};

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * Loty między kierunkami (A → B, oba z lotem bezpośrednim z naszych lotnisk) — do wycieczek po kilku miastach:
 * KTW → A → B → KRK. Tylko odcinki do PAIRS_MAX_KM, na najbliższe PAIRS_HORIZON_DAYS dni, raz na dobę.
 */
export const ryanairPairs: FlightProvider = {
  id: 'ryanair-pairs',
  label: 'Ryanair (loty między kierunkami)',
  enabled: () => config.pairs,
  scan: async (ctx) => {
    const dests = [...ctx.directDests].filter((d) => !ctx.homeAirports.includes(d) && !config.farOrigins.includes(d));
    const pos = new Map<string, { lat: number; lon: number }>();
    const lists = new Map<string, RouteRow[]>();
    ctx.progress(dests.length, 0);
    await Promise.all(
      dests.map(async (a) => {
        try {
          const rows = await ctx.run(() => getJson<RouteRow[]>(ROUTES_URL(a)));
          lists.set(a, rows);
          for (const r of rows) {
            const c = r.arrivalAirport.coordinates;
            if (c) pos.set(r.arrivalAirport.code, { lat: c.latitude, lon: c.longitude });
          }
        } catch (e) {
          ctx.log(`ryanair: trasy z ${a}: ${(e as Error).message}`);
        } finally {
          ctx.progress(0, 1);
        }
      }),
    );
    const want = new Set(dests);
    const pairs: { a: string; b: string; d: number }[] = [];
    for (const [a, rows] of lists) {
      for (const r of rows) {
        const b = r.arrivalAirport.code;
        if (r.operator !== 'FR' || r.connectingAirport || !want.has(b) || b === a) continue;
        const pa = pos.get(a);
        const pb = pos.get(b);
        if (!pa || !pb) continue;
        const d = km(pa, pb);
        if (d <= config.pairsMaxKm) pairs.push({ a, b, d });
      }
    }
    pairs.sort((x, y) => x.d - y.d);
    const chosen = pairs.slice(0, config.pairsMax);
    ctx.log(`ryanair: ${pairs.length} lotów między kierunkami do ${config.pairsMaxKm} km, sprawdzam ${chosen.length}`);
    const to = new Date(Date.parse(`${ctx.dateFrom}T00:00:00Z`) + (config.pairsHorizonDays - 1) * 864e5).toISOString().slice(0, 10);
    ctx.progress(chosen.length, 0);
    await Promise.all(
      chosen.map(async ({ a, b }) => {
        try {
          const fares = await ctx.run(() => fetchCalendar(a, b, ctx.dateFrom, to < ctx.dateTo ? to : ctx.dateTo, ctx.currency));
          ctx.save({ origin: a, dest: b, fares });
        } catch (e) {
          ctx.log(`ryanair: ${a}-${b} błąd: ${(e as Error).message}`);
        } finally {
          ctx.progress(0, 1);
        }
      }),
    );
  },
};

async function scanFrom(ctx: Parameters<FlightProvider['scan']>[0], froms: string[], keep: (dest: string) => boolean) {
  for (const origin of froms) {
    let routes: RouteRow[];
    try {
      routes = await ctx.run(() => getJson<RouteRow[]>(ROUTES_URL(origin)));
    } catch (e) {
      ctx.log(`ryanair: nie udało się pobrać tras z ${origin}: ${(e as Error).message}`);
      continue;
    }
    // Tylko loty bezpośrednie obsługiwane przez Ryanair
    const direct = routes.filter((r) => r.operator === 'FR' && !r.connectingAirport && keep(r.arrivalAirport.code));
    ctx.log(`ryanair: ${origin} → ${direct.length} tras`);
    ctx.progress(direct.length * 2, 0);

    await Promise.all(
      direct.map(async (r) => {
        const a = r.arrivalAirport;
        const airport: Airport = {
          code: a.code,
          name: a.name,
          city: a.city?.name ?? a.name,
          country: a.country?.name ?? '',
          countryCode: (a.country?.code ?? '').toLowerCase(),
          lat: a.coordinates?.latitude ?? null,
          lon: a.coordinates?.longitude ?? null,
          tz: a.timeZone,
        };
        ctx.saveAirport(airport);

        for (const [o, d] of [
          [origin, a.code],
          [a.code, origin],
        ]) {
          try {
            const fares = await ctx.run(() => fetchCalendar(o, d, ctx.dateFrom, ctx.dateTo, ctx.currency));
            ctx.save({ origin: o, dest: d, fares });
          } catch (e) {
            ctx.log(`ryanair: ${o}-${d} błąd: ${(e as Error).message}`);
          } finally {
            ctx.progress(0, 1);
          }
        }
      }),
    );
  }
}
