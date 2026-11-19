/**
 * Pełny koszt wyjazdu „od drzwi do drzwi”: liczba osób, bagaż i dojazd na lotnisko.
 * Wartości domyślne to szacunki — na stronie użytkownik może wpisać własne kwoty.
 */

export interface TripSettings {
  /** Liczba osób (1–4); pokoje 2-osobowe: ceil(osoby / 2). */
  people: number;
  /** Bagaż na osobę na jeden lot (zł). */
  bagCost: number;
  /** Dojazd na lotnisko w jedną stronę na osobę (zł), np. { KTW: 35, KRK: 60 }. */
  transfer: Record<string, number>;
  /** Wydatki na miejscu na osobę dziennie — tyle, ile w Polsce (zł); przeliczane wg poziomu cen w kraju. */
  dailySpend?: number;
}

export const DEFAULT_TRIP: TripSettings = { people: 2, bagCost: 0, transfer: {} };

/** Wydatki na miejscu (jedzenie, transport, atrakcje) — kwota, która wystarczyłaby na dzień w Polsce. */
export const SPEND_OPTIONS = [
  { id: 'none', label: 'nie liczę', cost: 0 },
  { id: 'low', label: 'oszczędnie, ok. 100 zł/dzień', cost: 100 },
  { id: 'mid', label: 'średnio, ok. 200 zł/dzień', cost: 200 },
  { id: 'high', label: 'wygodnie, ok. 350 zł/dzień', cost: 350 },
] as const;

/** Bagaż u tanich linii: orientacyjne ceny za jeden lot (zależą od trasy i terminu). */
export const BAG_OPTIONS = [
  { id: 'none', label: 'tylko mały plecak', cost: 0 },
  { id: 'cabin', label: 'walizka kabinowa 10 kg', cost: 70 },
  { id: 'checked', label: 'bagaż rejestrowany 20 kg', cost: 150 },
] as const;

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
  legs: { from: string; to: string }[],
  homeAirports: string[],
  hotelStayTotal: number | null,
  local: { spendDays: number; priceLevel: number | null; activeDays: number | null; cityTransfer?: number } = {
    spendDays: 0,
    priceLevel: null,
    activeDays: null,
  },
): CostBreakdown {
  const bags = s.bagCost * legs.length;
  // dojazd: na lotnisko wylotu i z lotniska powrotu (lotniska w Polsce, czyli z listy wylotów)
  const transfer = legs.reduce(
    (sum, l) => sum + (homeAirports.includes(l.from) ? (s.transfer[l.from] ?? 0) : 0) + (homeAirports.includes(l.to) ? (s.transfer[l.to] ?? 0) : 0),
    0,
  );
  const hotel = hotelStayTotal == null ? null : Math.round((hotelStayTotal * roomsFor(s.people)) / s.people);
  const spending = Math.round((s.dailySpend ?? 0) * local.spendDays * (local.priceLevel ?? 1));
  const cityTransfer = local.cityTransfer ?? 0;
  const total = Math.round(flights + bags + transfer + (hotel ?? 0) + cityTransfer + spending);
  const perDay = local.activeDays != null && local.activeDays >= 0.5 ? Math.round(total / local.activeDays) : null;
  return { flights, bags, transfer, hotel, cityTransfer, spending, total, perDay };
}

export const roomsFor = (people: number) => Math.ceil(Math.max(1, people) / 2);
