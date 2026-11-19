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
