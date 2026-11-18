/**
 * Moduł hotelowy — etap 1.
 *
 * Teraz: wyznaczamy okno pobytu dopasowane do lotów (zameldowanie w dniu przylotu,
 * wymeldowanie w dniu wylotu powrotnego) i budujemy linki wyszukiwania z tymi datami
 * (implementacja w shared/links.ts, bo korzysta z niej też statyczna strona).
 *
 * Etap 2 (do zrobienia): implementacja `HotelProvider` z prawdziwym API cen
 * (np. Booking Demand API, Hotellook/Travelpayouts, Amadeus Hotel Search),
 * żeby łączyć lot + hotel w jedną cenę pakietu i oceniać okazje łącznie.
 */
import type { StayWindow } from '../../../shared/links.ts';

export { stayWindow, hotelSearchLinks, type StayWindow } from '../../../shared/links.ts';

export interface HotelOffer {
  provider: string;
  name: string;
  stars: number | null;
  rating: number | null;
  pricePerStay: number;
  currency: string;
  url: string;
  lat: number | null;
  lon: number | null;
}

/** Kontrakt dla przyszłych dostawców cen hoteli. */
export interface HotelProvider {
  id: string;
  enabled: () => boolean;
  search: (q: { city: string; countryCode: string; stay: StayWindow; adults: number }) => Promise<HotelOffer[]>;
}

export const hotelProviders: HotelProvider[] = [];
