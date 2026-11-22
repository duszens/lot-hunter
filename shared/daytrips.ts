/**
 * Jednodniowe wypady: wylot rano, powrót wieczorem tego samego dnia — bez hotelu, często bez urlopu (sobota).
 * Liczone na kalendarzach cen (najtańszy lot dnia na trasie, z godzinami).
 */
import type { Calendars, Fare } from './engine.ts';
import { AFTER_ARRIVAL_MIN, arrivalLocal } from './onsite.ts';

export interface DayLeg {
  from: string;
  to: string;
  date: string;
  price: number;
  depTime: string;
  arrTime: string;
  /** Godzina przylotu oszacowana z odległości (dostawca nie podał). */
  estimated: boolean;
  link: string | null;
}

export interface DayTrip {
  dest: string;
  date: string;
  out: DayLeg;
  back: DayLeg;
  /** Bilety lotnicze razem (na osobę). */
  price: number;
  /** Godziny w mieście: od wyjścia z lotniska do wyjazdu na lotnisko. */
  hours: number;
  /** Dojazd z lotniska do miasta i z powrotem (zł, komunikacja), null = nie znamy. */
  transfer: number | null;
}

export interface DayTripQuery {
  origins: string[];
  /** Powrót na inne z lotnisk wylotu (KTW ↔ KRK). */
  mixAirports: boolean;
  from: string;
  to: string;
  /** Co najmniej tyle godzin w mieście. */
  minHours: number;
  /** Tylko soboty i niedziele (bez urlopu). */
  weekendOnly: boolean;
  maxPrice?: number;
}

/** Przy wypadzie bez bagażu rejestrowanego: na lotnisko 90 minut przed odlotem (z dojazdem z miasta). */
export const DAYTRIP_BEFORE_DEPARTURE_MIN = 90;

interface Place {
  lat: number | null;
  lon: number | null;
  tz?: string | null;
}

const wallMin = (local: string) => Date.parse(`${local.slice(0, 16)}:00Z`) / 60e3;
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

function dayLeg(f: Fare, from: Place | undefined, to: Place | undefined): DayLeg | null {
  if (!f.depTime) return null;
  const arr = arrivalLocal(f, from, to);
  if (!arr) return null;
  return { from: f.origin, to: f.dest, date: f.date, price: f.price, depTime: f.depTime.slice(0, 16), arrTime: arr.at, estimated: arr.estimated, link: f.link };
}

/**
 * Wszystkie wypady w zakresie dat; dla każdego kierunku najwyżej `perDest` najtańszych dni.
 * Warunki: powrót tego samego dnia z tego samego lotniska, w mieście co najmniej `minHours` godzin,
 * przylot do domu najpóźniej o 1:30 w nocy.
 */
export function dayTrips(
  cal: Calendars,
  airports: Map<string, Place & { countryCode?: string }>,
  q: DayTripQuery,
  /** Dojazd z lotniska do miasta w obie strony (zł), null = nie znamy. */
  transferOf: (code: string) => number | null = () => null,
  perDest = 3,
): DayTrip[] {
  const origins = new Set(q.origins);
  const byDest = new Map<string, DayTrip[]>();
  for (const [key, days] of cal) {
    const [o, d] = key.split('-');
    if (!origins.has(o) || origins.has(d)) continue;
    const homes = q.mixAirports ? q.origins : [o];
    for (const f of days.values()) {
      if (f.date < q.from || f.date > q.to) continue;
      if (q.weekendOnly && ![0, 6].includes(weekday(f.date))) continue;
      const out = dayLeg(f, airports.get(o), airports.get(d));
      if (!out) continue;
      for (const h of homes) {
        const r = cal.get(`${d}-${h}`)?.get(f.date);
        if (!r) continue;
        const back = dayLeg(r, airports.get(d), airports.get(h));
        if (!back) continue;
        const hours = (wallMin(back.depTime) - wallMin(out.arrTime) - AFTER_ARRIVAL_MIN - DAYTRIP_BEFORE_DEPARTURE_MIN) / 60;
        if (hours < q.minHours) continue;
        // powrót do domu: najpóźniej 1:30 następnego dnia
        if (wallMin(back.arrTime) - wallMin(`${f.date}T00:00`) > 25.5 * 60) continue;
        const price = Math.round(f.price + r.price);
        if (q.maxPrice && price > q.maxPrice) continue;
        const list = byDest.get(d) ?? [];
        list.push({ dest: d, date: f.date, out, back, price, hours: Math.round(hours * 10) / 10, transfer: transferOf(d) });
        byDest.set(d, list);
      }
    }
  }
  const out: DayTrip[] = [];
  for (const list of byDest.values()) {
    list.sort((a, b) => a.price - b.price || b.hours - a.hours);
    const seen = new Set<string>();
    for (const t of list) {
      if (seen.has(t.date)) continue;
      seen.add(t.date);
      out.push(t);
      if (seen.size >= perDest) break;
    }
  }
  return out.sort((a, b) => a.price - b.price);
}
