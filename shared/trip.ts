/**
 * Pełny koszt wyjazdu „od drzwi do drzwi”: liczba osób, bagaż i dojazd na lotnisko.
 * Wartości domyślne to szacunki — na stronie użytkownik może wpisać własne kwoty.
 */

export interface TripSettings {
  /** Liczba osób (1–4); pokoje 2-osobowe: ceil(osoby / 2). */
  people: number;
  /** Bagaż na osobę na jeden lot (zł) — gdy brak `bag`, stała kwota. */
  bagCost: number;
  /** Rodzaj bagażu (id z BAG_OPTIONS): cena liczona dla każdego lotu wg długości trasy i sezonu (bagPrice). */
  bag?: string;
  /** Dojazd na lotnisko w jedną stronę na osobę (zł), np. { KTW: 35, KRK: 60 }. */
  transfer: Record<string, number>;
  /** Wydatki na miejscu na osobę dziennie — tyle, ile w Polsce (zł); przeliczane wg poziomu cen w kraju. */
  dailySpend?: number;
  /** Auto na parkingu przy lotnisku: zł za dobę (za auto, dzielone na osoby, maks. 4 w aucie). */
  parking?: Record<string, number>;
}

export const DEFAULT_TRIP: TripSettings = { people: 2, bagCost: 0, transfer: {} };

/** Wydatki na miejscu (jedzenie, transport, atrakcje) — kwota, która wystarczyłaby na dzień w Polsce. */
export const SPEND_OPTIONS = [
  { id: 'none', label: 'nie liczę', cost: 0 },
  { id: 'low', label: 'oszczędnie, ok. 100 zł/dzień', cost: 100 },
  { id: 'mid', label: 'średnio, ok. 200 zł/dzień', cost: 200 },
  { id: 'high', label: 'wygodnie, ok. 350 zł/dzień', cost: 350 },
] as const;

/** Bagaż u tanich linii: średnie ceny za jeden lot; dokładniej liczy bagPrice (długość trasy, sezon). */
export const BAG_OPTIONS = [
  { id: 'none', label: 'tylko mały plecak', cost: 0 },
  { id: 'cabin', label: 'walizka kabinowa 10 kg (ok. 45–105 zł/lot)', cost: 70 },
  { id: 'checked', label: 'bagaż rejestrowany 20 kg (ok. 95–200 zł/lot)', cost: 140 },
] as const;

/**
 * Cena bagażu za jeden lot przy zakupie razem z biletem (Ryanair/Wizz Air, orientacyjnie, 2026): rośnie z długością
 * trasy; w szczycie sezonu (lipiec–sierpień, święta) ok. 20% drożej. Kupiony później — zwykle dwa razy drożej.
 * Walizka 10 kg = pierwszeństwo wejścia z walizką do kabiny (Ryanair) / WIZZ Priority.
 */
export function bagPrice(bag: string | undefined, km: number | null, date?: string): number {
  if (!bag || bag === 'none') return 0;
  const d = km ?? 1500;
  const tier = d < 800 ? 0 : d < 1600 ? 1 : d < 2500 ? 2 : 3;
  const base = bag === 'cabin' ? [45, 65, 85, 105][tier] : [95, 125, 155, 185][tier];
  const m = date ? Number(date.slice(5, 7)) : 0;
  const peak = m === 7 || m === 8 || (m === 12 && Number(date!.slice(8, 10)) >= 18);
  return Math.round((base * (peak ? 1.2 : 1)) / 5) * 5;
}

/** Miasta, z których najczęściej lata się z KTW/KRK (współrzędne do szacunku dojazdu). */
export const HOME_CITIES: { id: string; name: string; lat: number; lon: number }[] = [
  { id: 'katowice', name: 'Katowice', lat: 50.259, lon: 19.021 },
  { id: 'krakow', name: 'Kraków', lat: 50.062, lon: 19.938 },
  { id: 'gliwice', name: 'Gliwice', lat: 50.294, lon: 18.666 },
  { id: 'zabrze', name: 'Zabrze', lat: 50.324, lon: 18.786 },
  { id: 'bytom', name: 'Bytom', lat: 50.348, lon: 18.916 },
  { id: 'sosnowiec', name: 'Sosnowiec', lat: 50.286, lon: 19.104 },
  { id: 'tychy', name: 'Tychy', lat: 50.124, lon: 18.987 },
  { id: 'rybnik', name: 'Rybnik', lat: 50.103, lon: 18.546 },
  { id: 'bielsko', name: 'Bielsko-Biała', lat: 49.822, lon: 19.044 },
  { id: 'czestochowa', name: 'Częstochowa', lat: 50.812, lon: 19.12 },
  { id: 'oswiecim', name: 'Oświęcim', lat: 50.034, lon: 19.21 },
  { id: 'opole', name: 'Opole', lat: 50.675, lon: 17.921 },
  { id: 'kielce', name: 'Kielce', lat: 50.866, lon: 20.628 },
  { id: 'tarnow', name: 'Tarnów', lat: 50.012, lon: 20.986 },
  { id: 'nowysacz', name: 'Nowy Sącz', lat: 49.621, lon: 20.697 },
  { id: 'zakopane', name: 'Zakopane', lat: 49.299, lon: 19.949 },
  { id: 'rzeszow', name: 'Rzeszów', lat: 50.041, lon: 21.999 },
];

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * Szacunek dojazdu komunikacją (autobus/pociąg) w jedną stronę: cena i czas.
 * Droga ≈ 1,3 × odległość w linii prostej; ok. 15 zł + 0,3 zł/km;
 * czas: 20 min + pierwsze 60 km z prędkością 55 km/h (dojazdy lokalne), dalej 90 km/h (pociąg, autobus dalekobieżny).
 */
export function transferEstimate(city: { lat: number; lon: number }, airport: { lat: number | null; lon: number | null }) {
  if (airport.lat == null || airport.lon == null) return null;
  const road = km(city, { lat: airport.lat, lon: airport.lon }) * 1.3;
  const minutes = 20 + (Math.min(road, 60) / 55) * 60 + (Math.max(0, road - 60) / 90) * 60;
  return { cost: Math.round((15 + road * 0.3) / 5) * 5, minutes: Math.round(minutes / 5) * 5 };
}

export interface CostBreakdown {
  flights: number;
  bags: number;
  transfer: number;
  hotel: number | null;
  /** Dojazd z lotniska do miasta i z powrotem na miejscu (bilety, orientacyjnie). */
  cityTransfer: number;
  /** Wydatki na miejscu (dni × kwota dzienna × poziom cen w kraju). */
  spending: number;
  /** Suma na osobę. */
  total: number;
  /** Suma na dzień zwiedzania (null bez godzin lotów albo przy krótkim pobycie). */
  perDay: number | null;
}

/**
 * Koszt na osobę: loty + bagaż na każdy lot + dojazd tam i z powrotem + udział w pokoju
 * + wydatki na miejscu (spendDays dni, ceny w kraju priceLevel razy polskie).
 */
export function tripCost(
  s: TripSettings,
  flights: number,
  legs: { from: string; to: string; date?: string }[],
  homeAirports: string[],
  hotelStayTotal: number | null,
  local: { spendDays: number; priceLevel: number | null; activeDays: number | null; cityTransfer?: number; km?: number | null; days?: number } = {
    spendDays: 0,
    priceLevel: null,
    activeDays: null,
  },
): CostBreakdown {
  const bags = s.bag ? legs.reduce((a, l) => a + bagPrice(s.bag, local.km ?? null, l.date), 0) : s.bagCost * legs.length;
  // dojazd: na lotnisko wylotu i z lotniska powrotu (lotniska w Polsce, czyli z listy wylotów)
  let transfer = legs.reduce(
    (sum, l) => sum + (homeAirports.includes(l.from) ? (s.transfer[l.from] ?? 0) : 0) + (homeAirports.includes(l.to) ? (s.transfer[l.to] ?? 0) : 0),
    0,
  );
  // parking przy lotnisku wylotu na czas wyjazdu (doby od dnia wylotu do dnia powrotu)
  const first = legs[0];
  const last = legs[legs.length - 1];
  const parkDay = first && s.parking?.[first.from];
  if (parkDay && homeAirports.includes(first.from) && first.date && last.date && legs.length > 1) {
    const days = Math.round((Date.parse(last.date) - Date.parse(first.date)) / 864e5) + 1;
    transfer += Math.round(parkingCost(parkDay, days) / Math.min(4, Math.max(1, s.people)));
  }
  const hotel = hotelStayTotal == null ? null : Math.round((hotelStayTotal * roomsFor(s.people)) / s.people);
  const spending = Math.round((s.dailySpend ?? 0) * local.spendDays * (local.priceLevel ?? 1));
  const cityTransfer = local.cityTransfer ?? 0;
  const total = Math.round(flights + bags + transfer + (hotel ?? 0) + cityTransfer + spending);
  const perDay = local.activeDays != null && local.activeDays >= 0.5 ? Math.round(total / local.activeDays) : null;
  return { flights, bags, transfer, hotel, cityTransfer, spending, total, perDay };
}

/** Parking za `days` dób przy stawce dobowej (taryfy długoterminowe: pierwsze dni drożej, potem taniej). */
export const parkingCost = (perDay: number, days: number) => Math.round(perDay * Math.min(days, 3) + perDay * 0.6 * Math.max(0, days - 3));

export const roomsFor = (people: number) => Math.ceil(Math.max(1, people) / 2);
