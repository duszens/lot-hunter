/**
 * Realny czas na miejscu: od wyjścia z lotniska po przylocie do wyjazdu na lotnisko przed powrotem.
 * Wyszukiwarki pokazują godziny lotów — tu liczymy, ile z wyjazdu zostaje na zwiedzanie.
 */
import { localToUtc, utcToLocal } from './sun.ts';

/** Po przylocie: wyjście z lotniska i dojazd do miasta. */
export const AFTER_ARRIVAL_MIN = 60;
/** Przed odlotem: dojazd na lotnisko i kontrola bezpieczeństwa. */
export const BEFORE_DEPARTURE_MIN = 120;
/** Godziny „aktywne” w ciągu dnia (od 8:00 do 22:00). */
const DAY_START = 8 * 60;
const DAY_END = 22 * 60;
export const ACTIVE_HOURS_PER_DAY = (DAY_END - DAY_START) / 60;

export interface OnSite {
  /** Przylot i odlot, czas lokalny "YYYY-MM-DDTHH:MM". */
  arrival: string;
  departure: string;
  /** Godziny na miejscu (od wyjścia z lotniska do wyjazdu na lotnisko). */
  hours: number;
  /** Z tego godziny między 8:00 a 22:00. */
  activeHours: number;
  /** activeHours / 14 — ile to „pełnych dni” zwiedzania. */
  days: number;
  /** Godzina przylotu oszacowana (dostawca podał tylko wylot). */
  estimated: boolean;
}

interface Place {
  lat: number | null;
  lon: number | null;
  tz?: string | null;
}
interface LegTimes {
  depTime: string | null;
  arrTime: string | null;
}

const km = (a: Place, b: Place) => {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Czas lotu z odległości: ok. 35 min na start i lądowanie + 800 km/h. */
export const flightMinutes = (distKm: number) => Math.round(35 + (distKm / 800) * 60);

/** Przylot w czasie lokalnym lotniska docelowego — podany albo oszacowany z godziny wylotu i odległości. */
export function arrivalLocal(leg: LegTimes, from: Place | undefined, to: Place | undefined): { at: string; estimated: boolean } | null {
  if (leg.arrTime) return { at: leg.arrTime.slice(0, 16), estimated: false };
  if (!leg.depTime || !from || !to) return null;
  const dist = km(from, to);
  if (dist == null) return null;
  const arrUtc = localToUtc(leg.depTime, from.tz) + flightMinutes(dist) * 60e3;
  return { at: utcToLocal(arrUtc, to.tz), estimated: true };
}

const wallMin = (local: string) => Date.parse(`${local.slice(0, 16)}:00Z`) / 60e3;

/** Minuty między start a end (zegar lokalny), które wypadają między 8:00 a 22:00. */
function activeMinutes(start: number, end: number) {
  let sum = 0;
  for (let day = Math.floor(start / 1440) * 1440; day < end; day += 1440) {
    const a = Math.max(start, day + DAY_START);
    const b = Math.min(end, day + DAY_END);
    if (b > a) sum += b - a;
  }
  return sum;
}

/**
 * Czas na miejscu dla wyjazdu: przylot (wylot tam) → odlot (powrót).
 * dest = lotnisko przylotu, backFrom = lotnisko powrotu (inne przy objazdówce).
 */
export function onSiteTime(
  outbound: LegTimes,
  inbound: LegTimes,
  origin: Place | undefined,
  dest: Place | undefined,
  backFrom: Place | undefined,
): OnSite | null {
  const arr = arrivalLocal(outbound, origin, dest);
  if (!arr || !inbound.depTime) return null;
  const departure = inbound.depTime.slice(0, 16);
  const totalMin = (localToUtc(departure, backFrom?.tz) - localToUtc(arr.at, dest?.tz)) / 60e3 - AFTER_ARRIVAL_MIN - BEFORE_DEPARTURE_MIN;
  if (!Number.isFinite(totalMin)) return null;
  const start = wallMin(arr.at) + AFTER_ARRIVAL_MIN;
  const end = wallMin(departure) - BEFORE_DEPARTURE_MIN;
  const active = end > start ? activeMinutes(start, end) : 0;
  return {
    arrival: arr.at,
    departure,
    hours: Math.max(0, Math.round(totalMin / 60)),
    activeHours: Math.round(active / 60),
    days: Math.round((active / 60 / ACTIVE_HOURS_PER_DAY) * 10) / 10,
    estimated: arr.estimated,
  };
}
