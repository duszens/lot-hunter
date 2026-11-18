/** Linki rezerwacji i okno pobytu — bez zależności od Node, używane też w przeglądarce. */
import { diffDays } from './dates.ts';

export const ryanairOneWayLink = (o: string, d: string, date: string) =>
  `https://www.ryanair.com/pl/pl/trip/flights/select?adults=1&teens=0&children=0&infants=0&dateOut=${date}&isConnectedFlight=false&isReturn=false&discount=0&originIata=${o}&destinationIata=${d}`;

export const ryanairReturnLink = (o: string, d: string, dateOut: string, dateIn: string) =>
  `https://www.ryanair.com/pl/pl/trip/flights/select?adults=1&teens=0&children=0&infants=0&dateOut=${dateOut}&dateIn=${dateIn}&isConnectedFlight=false&isReturn=true&discount=0&originIata=${o}&destinationIata=${d}`;

export interface StayWindow {
  checkIn: string;
  checkOut: string;
  nights: number;
}

/** Okno pobytu na podstawie faktycznych godzin lotów. */
export function stayWindow(
  outbound: { date: string; arrTime: string | null },
  inbound: { date: string; depTime: string | null },
): StayWindow {
  // zameldowanie w dniu przylotu, wymeldowanie w dniu lotu powrotnego
  const checkIn = (outbound.arrTime ?? outbound.date).slice(0, 10);
  const checkOut = (inbound.depTime ?? inbound.date).slice(0, 10);
  return { checkIn, checkOut, nights: Math.max(diffDays(checkIn, checkOut), 0) };
}

export function hotelSearchLinks(city: string, _countryCode: string, stay: StayWindow, adults = 2) {
  if (stay.nights < 1) return [];
  const booking = new URL('https://www.booking.com/searchresults.pl.html');
  booking.search = new URLSearchParams({
    ss: city,
    checkin: stay.checkIn,
    checkout: stay.checkOut,
    group_adults: String(adults),
    no_rooms: '1',
    group_children: '0',
    lang: 'pl',
    selected_currency: 'PLN',
  }).toString();

  const airbnb = new URL(`https://www.airbnb.pl/s/${encodeURIComponent(city)}/homes`);
  airbnb.search = new URLSearchParams({
    checkin: stay.checkIn,
    checkout: stay.checkOut,
    adults: String(adults),
  }).toString();

  return [
    { label: 'Booking.com', url: booking.toString() },
    { label: 'Airbnb', url: airbnb.toString() },
  ];
}
