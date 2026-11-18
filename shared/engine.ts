/**
 * Silnik okazji — czysta logika, bez bazy i bez Node. Używa go serwer (dane z SQLite)
 * i statyczna strona (dane z pliku JSON wygenerowanego przez GitHub Actions).
 *
 * Dla każdego kierunku (np. KTW→STN) liczymy "typową cenę" = medianę wszystkich znanych cen
 * na tej trasie: bieżący kalendarz na najbliższe miesiące + historia zmian z ostatnich 120 dni.
 * Lot (lub para wylot + powrót) jest okazją, gdy jest wyraźnie tańszy od typowej ceny
 * albo należy do najtańszych terminów na tej trasie.
 */
import { addDays, diffDays } from './dates.ts';
import { hotelSearchLinks, ryanairReturnLink, stayWindow } from './links.ts';
import { hotelsForStay, type DealHotel, type HotelData } from './hotels.ts';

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

export type AirportRef = Pick<Airport, 'code' | 'name' | 'city' | 'country' | 'countryCode'>;

/** Najtańszy lot danego dnia na trasie. */
export interface Fare {
  provider: string;
  origin: string;
  dest: string;
  date: string;
  depTime: string | null;
  arrTime: string | null;
  price: number;
  prevPrice: number | null;
  carrier: string | null;
  link: string | null;
}

/** Klucz "O-D" → data → najtańszy lot (spośród dostawców). */
export type Calendars = Map<string, Map<string, Fare>>;

export interface Dataset {
  airports: Map<string, Airport>;
  calendars: Calendars;
  /** Typowa cena w jedną stronę dla każdego kierunku. */
  baselines: Map<string, number>;
  /** Ceny hoteli na terminy pobytu (opcjonalnie). */
  hotels?: HotelData;
}

export interface DealQuery {
  origins: string[];
  tripType: 'return' | 'oneway';
  minNights: number;
  maxNights: number;
  dateFrom?: string;
  dateTo?: string;
  maxPrice?: number;
  countries?: string[];
  dest?: string;
  weekendOnly?: boolean;
  mixAirports: boolean; // wylot z KTW, powrót do KRK (i odwrotnie)
  minDiscount: number; // 0..1
  perRoute: number;
  sort: 'score' | 'price' | 'date' | 'discount' | 'package' | 'combo';
  limit: number;
}

export interface Leg {
  from: string;
  to: string;
  date: string;
  depTime: string | null;
  arrTime: string | null;
  price: number;
  prevPrice: number | null;
  carrier: string | null;
  provider: string;
  link: string | null;
}

export interface Deal {
  id: string;
  tripType: 'return' | 'oneway';
  origin: AirportRef;
  destination: AirportRef;
  returnTo: AirportRef | null;
  outbound: Leg;
  inbound: Leg | null;
  nights: number | null;
  price: number;
  typicalPrice: number;
  discount: number; // 0..1
  percentile: number; // 0 = najtańszy termin na trasie
  score: number; // 0..100
  tier: 'exceptional' | 'great' | 'good';
  priceDrop: number; // o ile spadła cena od poprzedniego skanu
  distanceKm: number | null;
  bookLink: string | null;
  stay: { checkIn: string; checkOut: string; nights: number } | null;
  hotelLinks: { label: string; url: string }[];
  /** Hotele na termin pobytu i koszt wyjazdu na osobę (lot + pół pokoju 2-os.). */
  hotel: DealHotel | null;
}

export interface RouteCalendar {
  outbound: { prices: { date: string; price: number }[]; typical: number | null };
  inbound: { prices: { date: string; price: number }[]; typical: number | null };
}

export const MIN_SAMPLES = 8;

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const haversine = (a: Airport, b: Airport) => {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
};

const ref = (a: Airport | undefined, code: string): AirportRef =>
  a
    ? { code: a.code, name: a.name, city: a.city, country: a.country, countryCode: a.countryCode }
    : { code, name: code, city: code, country: '', countryCode: '' };

/** Składa kalendarze z listy lotów: tylko przyszłe daty, najtańszy lot na dzień. */
export function buildCalendars(fares: Iterable<Fare>, today: string): Calendars {
  const cal: Calendars = new Map();
  for (const f of fares) {
    if (f.date <= today) continue;
    const key = `${f.origin}-${f.dest}`;
    const m = cal.get(key) ?? new Map<string, Fare>();
    cal.set(key, m);
    const cur = m.get(f.date);
    if (!cur || f.price < cur.price) m.set(f.date, f);
  }
  return cal;
}

/** Typowa cena dla każdego kierunku: mediana kalendarza i historii zmian cen. */
export function computeBaselines(cal: Calendars, history: { origin: string; dest: string; price: number }[]) {
  const samples = new Map<string, number[]>();
  for (const [key, m] of cal) samples.set(key, [...m.values()].map((f) => f.price));
  for (const h of history) samples.get(`${h.origin}-${h.dest}`)?.push(h.price);
  const out = new Map<string, number>();
  for (const [key, xs] of samples) if (xs.length >= MIN_SAMPLES) out.set(key, median(xs));
  return out;
}

const toLeg = (f: Fare): Leg => ({
  from: f.origin,
  to: f.dest,
  date: f.date,
  depTime: f.depTime,
  arrTime: f.arrTime,
  price: f.price,
  prevPrice: f.prevPrice,
  carrier: f.carrier,
  provider: f.provider,
  link: f.link,
});

/** 0–100: głównie wielkość rabatu względem typowej ceny, plus pozycja wśród terminów na trasie. */
const scoreOf = (discount: number, percentile: number) => {
  const d = Math.min(Math.max(discount, 0) / 0.7, 1);
  const p = (1 - percentile) ** 2;
  return Math.round(100 * Math.min(1, 0.7 * d + 0.3 * p));
};

const tierOf = (discount: number): Deal['tier'] =>
  discount >= 0.6 ? 'exceptional' : discount >= 0.45 ? 'great' : 'good';

/** Pozycja wartości w posortowanej tablicy (0 = najtańsza, 1 = najdroższa). */
const percentileIn = (sorted: number[], v: number) => {
  if (sorted.length <= 1) return 0;
  let lo = 0;
  while (lo < sorted.length && sorted[lo] < v) lo++;
  return lo / (sorted.length - 1);
};

const isWeekendTrip = (out: string, back: string | null) => {
  const dOut = new Date(`${out}T00:00:00Z`).getUTCDay();
  if (!back) return dOut === 4 || dOut === 5 || dOut === 6;
  const dBack = new Date(`${back}T00:00:00Z`).getUTCDay();
  const nights = diffDays(out, back);
  return [4, 5, 6].includes(dOut) && [0, 1].includes(dBack) && nights <= 4;
};

export function findDeals(data: Dataset, q: DealQuery, today: string): { deals: Deal[]; candidates: number } {
  const { airports, calendars: cal, baselines: base } = data;
  const from = q.dateFrom && q.dateFrom > today ? q.dateFrom : addDays(today, 1);
  const to = q.dateTo ?? '9999-12-31';
  const origins = new Set(q.origins);

  // wszystkie kierunki wylotu z wybranych lotnisk
  const outKeys = [...cal.keys()].filter((k) => origins.has(k.split('-')[0]) && !origins.has(k.split('-')[1]));
  const all: Deal[] = [];
  let candidates = 0;

  for (const outKey of outKeys) {
    const [o, d] = outKey.split('-');
    if (q.dest && d !== q.dest) continue;
    const destAp = airports.get(d);
    if (q.countries?.length && !q.countries.includes(destAp?.countryCode ?? '')) continue;
    const outCal = cal.get(outKey)!;
    const baseOut = base.get(outKey);
    if (!baseOut) continue;

    const routeDeals: Deal[] = [];

    if (q.tripType === 'oneway') {
      const prices = [...outCal.values()].map((f) => f.price).sort((a, b) => a - b);
      for (const f of outCal.values()) {
        if (f.date < from || f.date > to) continue;
        if (q.weekendOnly && !isWeekendTrip(f.date, null)) continue;
        candidates++;
        const discount = 1 - f.price / baseOut;
        const pct = percentileIn(prices, f.price);
        routeDeals.push(buildDeal(q, data, o, d, null, f, null, baseOut, discount, pct));
      }
    } else {
      const returnHomes = q.mixAirports ? [...origins] : [o];
      const rets = returnHomes
        .map((h) => ({ h, cal: cal.get(`${d}-${h}`), base: base.get(`${d}-${h}`) }))
        .filter((r): r is { h: string; cal: Map<string, Fare>; base: number } => Boolean(r.cal && r.base));
      if (!rets.length) continue;

      // najlepsza kombinacja dla każdego dnia wylotu
      const best: { out: Fare; ret: Fare; total: number; baseline: number }[] = [];
      for (const f of outCal.values()) {
        let pick: (typeof best)[number] | null = null;
        for (let n = q.minNights; n <= q.maxNights; n++) {
          const back = addDays(f.date, n);
          for (const r of rets) {
            const rf = r.cal.get(back);
            if (!rf) continue;
            const total = f.price + rf.price;
            const baseline = baseOut + r.base;
            // porównujemy względem typowej ceny, by uczciwie wybrać między KTW i KRK
            if (!pick || total / baseline < pick.total / pick.baseline) pick = { out: f, ret: rf, total, baseline };
          }
        }
        if (pick) best.push(pick);
      }
      if (best.length < MIN_SAMPLES) continue;
      const totals = best.map((b) => b.total).sort((a, b) => a - b);
      // typowa cena wyjazdu = mediana najlepszych kombinacji na tej trasie (dla zadanej długości pobytu),
      // ale nie wyższa niż suma typowych cen w jedną stronę (uwzględnia historię)
      const typical = Math.min(median(totals), median(best.map((b) => b.baseline)));
      for (const b of best) {
        if (b.out.date < from || b.out.date > to) continue;
        if (q.weekendOnly && !isWeekendTrip(b.out.date, b.ret.date)) continue;
        candidates++;
        const discount = 1 - b.total / typical;
        const pct = percentileIn(totals, b.total);
        routeDeals.push(buildDeal(q, data, o, d, b.ret.dest, b.out, b.ret, typical, discount, pct));
      }
    }

    // tylko atrakcyjne: wyraźny rabat albo absolutnie najtańsze terminy na trasie
    const good = routeDeals
      .filter((x) => x.discount >= q.minDiscount || (x.percentile <= 0.03 && x.discount >= q.minDiscount * 0.6))
      .filter((x) => !q.maxPrice || x.price <= q.maxPrice)
      .sort((a, b) => b.score - a.score || a.price - b.price);

    // kilka najlepszych terminów na trasę, rozłożonych w czasie
    const picked: Deal[] = [];
    for (const x of good) {
      if (picked.length >= q.perRoute) break;
      if (picked.some((p) => Math.abs(diffDays(p.outbound.date, x.outbound.date)) < 6)) continue;
      picked.push(x);
    }
    all.push(...picked);
  }

  for (const x of all) {
    x.hotel = hotelsForStay(data.hotels, x.destination.code, x.destination.city, x.stay, {
      price: x.price,
      typical: x.typicalPrice,
      percentile: x.percentile,
    });
  }

  const sorters: Record<DealQuery['sort'], (a: Deal, b: Deal) => number> = {
    score: (a, b) => b.score - a.score || a.price - b.price,
    price: (a, b) => a.price - b.price,
    date: (a, b) => a.outbound.date.localeCompare(b.outbound.date) || a.price - b.price,
    discount: (a, b) => b.discount - a.discount,
    // najtańszy wyjazd z noclegiem na osobę; okazje bez cen hoteli na końcu
    package: (a, b) => (a.hotel?.perPerson ?? Infinity) - (b.hotel?.perPerson ?? Infinity) || a.price - b.price,
    // ocena łączna lot + hotel; okazje bez oceny wyjazdu na końcu, wg samego lotu
    combo: (a, b) => (b.hotel?.score ?? -1) - (a.hotel?.score ?? -1) || b.score - a.score,
  };
  all.sort(sorters[q.sort]);
  return { deals: all.slice(0, q.limit), candidates };
}

function buildDeal(
  q: DealQuery,
  data: Dataset,
  o: string,
  d: string,
  backTo: string | null,
  out: Fare,
  ret: Fare | null,
  typical: number,
  discount: number,
  percentile: number,
): Deal {
  const airports = data.airports;
  const price = Math.round((out.price + (ret?.price ?? 0)) * 100) / 100;
  const drop = (f: Fare | null) => (f?.prevPrice && f.prevPrice > f.price ? f.prevPrice - f.price : 0);
  const origin = ref(airports.get(o), o);
  const destination = ref(airports.get(d), d);
  const outbound = toLeg(out);
  const inbound = ret ? toLeg(ret) : null;

  let bookLink = outbound.link;
  if (ret && out.provider === 'ryanair' && ret.provider === 'ryanair' && backTo === o) {
    bookLink = ryanairReturnLink(o, d, out.date, ret.date);
  }
  const stay = inbound ? stayWindow(outbound, inbound) : null;
  const oAp = airports.get(o);
  const dAp = airports.get(d);

  return {
    id: `${q.tripType}:${o}-${d}${backTo ? `-${backTo}` : ''}:${out.date}${ret ? `:${ret.date}` : ''}`,
    tripType: q.tripType,
    origin,
    destination,
    returnTo: backTo ? ref(airports.get(backTo), backTo) : null,
    outbound,
    inbound,
    nights: ret ? diffDays(out.date, ret.date) : null,
    price,
    typicalPrice: Math.round(typical),
    discount: Math.round(discount * 1000) / 1000,
    percentile: Math.round(percentile * 1000) / 1000,
    score: scoreOf(discount, percentile),
    tier: tierOf(discount),
    priceDrop: Math.round(drop(out) + drop(ret)),
    distanceKm: oAp && dAp ? haversine(oAp, dAp) : null,
    bookLink,
    stay,
    hotelLinks: stay ? hotelSearchLinks(destination.city, destination.countryCode, stay) : [],
    hotel: null, // uzupełniane w findDeals tylko dla wybranych okazji
  };
}

/** Kalendarz cen trasy w obie strony — do wykresu w szczegółach okazji. */
export function routeCalendar(data: Dataset, o: string, d: string, back?: string): RouteCalendar {
  const pick = (k: string) =>
    [...(data.calendars.get(k)?.values() ?? [])]
      .map((f) => ({ date: f.date, price: f.price }))
      .sort((a, b) => a.date.localeCompare(b.date));
  const backKey = `${d}-${back ?? o}`;
  return {
    outbound: { prices: pick(`${o}-${d}`), typical: data.baselines.get(`${o}-${d}`) ?? null },
    inbound: { prices: pick(backKey), typical: data.baselines.get(backKey) ?? null },
  };
}
