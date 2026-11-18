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
}

export const DEFAULT_TRIP: TripSettings = { people: 2, bagCost: 0, transfer: {} };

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
 * Droga ≈ 1,3 × odległość w linii prostej; ok. 15 zł + 0,3 zł/km; ok. 20 min + 55 km/h.
 */
export function transferEstimate(city: { lat: number; lon: number }, airport: { lat: number | null; lon: number | null }) {
  if (airport.lat == null || airport.lon == null) return null;
  const road = km(city, { lat: airport.lat, lon: airport.lon }) * 1.3;
  return { cost: Math.round((15 + road * 0.3) / 5) * 5, minutes: Math.round((20 + (road / 55) * 60) / 5) * 5 };
}

export interface CostBreakdown {
  flights: number;
  bags: number;
  transfer: number;
  hotel: number | null;
  /** Suma na osobę. */
  total: number;
}

/** Koszt na osobę: loty + bagaż na każdy lot + dojazd tam i z powrotem + udział w pokoju. */
export function tripCost(
  s: TripSettings,
  flights: number,
  legs: { from: string; to: string }[],
  homeAirports: string[],
  hotelStayTotal: number | null,
): CostBreakdown {
  const bags = s.bagCost * legs.length;
  // dojazd: na lotnisko wylotu i z lotniska powrotu (lotniska w Polsce, czyli z listy wylotów)
  const transfer = legs.reduce(
    (sum, l) => sum + (homeAirports.includes(l.from) ? (s.transfer[l.from] ?? 0) : 0) + (homeAirports.includes(l.to) ? (s.transfer[l.to] ?? 0) : 0),
    0,
  );
  const hotel = hotelStayTotal == null ? null : Math.round((hotelStayTotal * roomsFor(s.people)) / s.people);
  return { flights, bags, transfer, hotel, total: Math.round(flights + bags + transfer + (hotel ?? 0)) };
}

export const roomsFor = (people: number) => Math.ceil(Math.max(1, people) / 2);
