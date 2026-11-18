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
}

/** [indeks hotelu, cena za noc w PLN, najtańszy serwis]; cena null = brak wolnych pokoi */
export type StayRate = [number, number | null, string | null];

export interface CityHotels {
  hotels: HotelInfo[];
  /** "YYYY-MM-DD|YYYY-MM-DD" (zameldowanie|wymeldowanie) → ceny hoteli dostępnych w tym terminie */
  stays: Record<string, StayRate[]>;
  /** Typowa cena najtańszego z wybranych hoteli za noc (mediana ze wszystkich terminów). */
  typicalNightly: number | null;
}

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
  /** Lot + połowa ceny pokoju 2-os. — koszt wyjazdu na osobę. */
  perPerson: number;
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
  flightPrice: number,
): DealHotel | null {
  if (!data || !stay || stay.nights < 1) return null;
  const geo = HOTEL_GEO[destCode];
  const c = geo ? data.cities[geo] : undefined;
  if (!c) return null;
  const rates = c.stays[stayKey(stay.checkIn, stay.checkOut)];
  const base = { checkIn: stay.checkIn, checkOut: stay.checkOut, nights: stay.nights };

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
        };
      })
      .filter((o): o is HotelOffer => o !== null)
      .sort((a, b) => a.total - b.total);
    const soldOut = rates.length - offers.length;
    if (offers.length) {
      const stayTotal = offers[0].total;
      return { ...base, exact: true, offers, soldOut, stayTotal, perPerson: Math.round(flightPrice + stayTotal / 2) };
    }
  }
  if (!c.typicalNightly) return null;
  const stayTotal = Math.round(c.typicalNightly * stay.nights);
  return {
    ...base,
    exact: false,
    offers: [],
    soldOut: rates?.length ?? 0,
    stayTotal,
    perPerson: Math.round(flightPrice + stayTotal / 2),
  };
}
