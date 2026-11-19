/**
 * Hotele dopasowane do lotów — wspólne dla serwera i przeglądarki.
 *
 * Skaner (server/src/hotels/xotelo.ts) zapisuje dla każdego miasta kilka dobrze ocenianych hoteli
 * i ich ceny za noc na konkretne terminy pobytu (zameldowanie w dniu przylotu, wymeldowanie
 * w dniu powrotu). Tu łączymy je z okazjami lotniczymi.
 */
import { HOTEL_GEO } from './hotel-geo.ts';
import { hotelSearchLinks } from './links.ts';

export interface HotelInfo {
  key: string; // identyfikator hotelu w TripAdvisorze (g…-d…)
  name: string;
  type: string;
  rating: number | null;
  reviews: number | null;
  /** Położenie hotelu (do trasy z lotniska). */
  lat?: number | null;
  lon?: number | null;
}

/** [indeks hotelu, cena za noc w PLN, najtańszy serwis]; cena null = brak wolnych pokoi */
export type StayRate = [number, number | null, string | null];

export interface CityHotels {
  hotels: HotelInfo[];
  /** "YYYY-MM-DD|YYYY-MM-DD" (zameldowanie|wymeldowanie) → ceny hoteli dostępnych w tym terminie */
  stays: Record<string, StayRate[]>;
  /** Typowa cena najtańszego z wybranych hoteli za noc (mediana ze wszystkich terminów). */
  typicalNightly: number | null;
  /** Z ilu terminów policzono typicalNightly (ocena łączna wymaga co najmniej MIN_HOTEL_SAMPLES). */
  samples?: number;
  /** Z ilu różnych miesięcy pochodzą te terminy (ochrona przed sezonowością, np. same święta). */
  months?: number;
}

/** Minimalna liczba terminów z cenami w mieście i liczba różnych miesięcy, żeby ocenić wyjazd łącznie. */
export const MIN_HOTEL_SAMPLES = 5;
export const MIN_HOTEL_MONTHS = 2;

export interface HotelData {
  updatedAt: string;
  /** identyfikator miasta (HOTEL_GEO) → hotele */
  cities: Record<string, CityHotels>;
}

export interface HotelOffer {
  name: string;
  type: string;
  rating: number | null;
  reviews: number | null;
  nightly: number;
  total: number;
  provider: string;
  url: string;
  lat: number | null;
  lon: number | null;
}

export interface DealHotel {
  checkIn: string;
  checkOut: string;
  nights: number;
  /** true = ceny na dokładnie ten termin; false = szacunek z innych terminów w tym mieście */
  exact: boolean;
  offers: HotelOffer[];
  /** Ile sprawdzonych hoteli nie ma wolnych pokoi w tym terminie. */
  soldOut: number;
  /** Najtańszy hotel za cały pobyt (pokój 2-os.). */
  stayTotal: number;
  /** Lot + udział w pokoju 2-os. — koszt wyjazdu na osobę. */
  perPerson: number;
  /** Typowy koszt wyjazdu na osobę: typowa cena lotów + typowy nocleg w mieście (null = za mało danych). */
  typicalPerPerson: number | null;
  /** Rabat całego wyjazdu względem typowego kosztu (0..1, null = brak oceny). */
  discount: number | null;
  /** Wynik 0–100 całego wyjazdu (lot + hotel). */
  score: number | null;
}

/**
 * Ocena łączna: rabat liczony od typowego kosztu wyjazdu (loty + nocleg), a nie samego lotu.
 * Tani lot do drogiego w tym terminie miasta wypada słabiej, tani lot + tani hotel — lepiej.
 * Rabaty wyjazdów są mniejsze niż samych lotów (hotel „rozcieńcza” rabat), stąd skala do 50%.
 */
export function packageScore(discount: number, flightPercentile: number) {
  const d = Math.min(Math.max(discount, 0) / 0.5, 1);
  const p = (1 - flightPercentile) ** 2;
  return Math.round(100 * Math.min(1, 0.75 * d + 0.25 * p));
}

export const stayKey = (checkIn: string, checkOut: string) => `${checkIn}|${checkOut}`;

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Link do konkretnego hotelu z datami pobytu (wyszukiwarka Booking.com). */
export function hotelLink(name: string, city: string, checkIn: string, checkOut: string) {
  const [booking] = hotelSearchLinks(`${name}, ${city}`, '', { checkIn, checkOut, nights: 1 });
  return booking.url;
}

/** Hotele dla okazji: dokładne ceny na termin pobytu albo szacunek z innych terminów. */
export function hotelsForStay(
  data: HotelData | undefined,
  destCode: string,
  city: string,
  stay: { checkIn: string; checkOut: string; nights: number } | null,
  flight: { price: number; typical: number; percentile: number },
  people = 2,
): DealHotel | null {
  if (!data || !stay || stay.nights < 1) return null;
  const geo = HOTEL_GEO[destCode];
  const c = geo ? data.cities[geo] : undefined;
  if (!c) return null;
  const rates = c.stays[stayKey(stay.checkIn, stay.checkOut)];
  const base = { checkIn: stay.checkIn, checkOut: stay.checkOut, nights: stay.nights };
  // udział jednej osoby w pokojach 2-os.: 1 osoba = cały pokój, 3 osoby = 2 pokoje na 3
  const share = Math.ceil(Math.max(1, people) / 2) / Math.max(1, people);
  const typicalPerPerson =
    c.typicalNightly && (c.samples ?? 0) >= MIN_HOTEL_SAMPLES && (c.months ?? 0) >= MIN_HOTEL_MONTHS
      ? Math.round(flight.typical + c.typicalNightly * stay.nights * share)
      : null;
  const rate = (stayTotal: number) => {
    const perPerson = Math.round(flight.price + stayTotal * share);
    const discount = typicalPerPerson ? Math.round((1 - perPerson / typicalPerPerson) * 1000) / 1000 : null;
    return {
      stayTotal,
      perPerson,
      typicalPerPerson,
      discount,
      score: discount == null ? null : packageScore(discount, flight.percentile),
    };
  };

  if (rates?.length) {
    const offers = rates
      .map(([i, nightly, provider]): HotelOffer | null => {
        const h = c.hotels[i];
        if (!h || nightly == null) return null;
        return {
          name: h.name,
          type: h.type,
          rating: h.rating,
          reviews: h.reviews,
          nightly,
          total: Math.round(nightly * stay.nights),
          provider: provider ?? '',
          url: hotelLink(h.name, city, stay.checkIn, stay.checkOut),
          lat: h.lat ?? null,
          lon: h.lon ?? null,
        };
      })
      .filter((o): o is HotelOffer => o !== null)
      .sort((a, b) => a.total - b.total);
    const soldOut = rates.length - offers.length;
    if (offers.length) {
      return { ...base, exact: true, offers, soldOut, ...rate(offers[0].total) };
    }
  }
  if (!c.typicalNightly) return null;
  return {
    ...base,
    exact: false,
    offers: [],
    soldOut: rates?.length ?? 0,
    ...rate(Math.round(c.typicalNightly * stay.nights)),
  };
}
