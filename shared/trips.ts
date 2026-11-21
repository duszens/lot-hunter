/**
 * Wycieczki: po kilku miastach (KTW → A → B → KRK, jak Kiwi „Nomad”) i wspólny kierunek dla znajomych
 * z różnych lotnisk (każdy leci ze swojego, spotykacie się na miejscu w tych samych dniach).
 * Czysta logika na kalendarzach cen (shared/engine.ts).
 */
import { addDays } from './dates.ts';
import type { Calendars, Fare } from './engine.ts';

export interface ChainLeg {
  from: string;
  to: string;
  date: string;
  price: number;
  depTime: string | null;
  arrTime: string | null;
  link: string | null;
}

export interface Itinerary {
  /** Miasta po kolei (kody lotnisk), bez lotniska wylotu i powrotu. */
  stops: string[];
  /** Noce w każdym mieście. */
  nights: number[];
  legs: ChainLeg[];
  total: number;
}

const leg = (f: Fare): ChainLeg => ({ from: f.origin, to: f.dest, date: f.date, price: f.price, depTime: f.depTime, arrTime: f.arrTime, link: f.link });

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

export interface ChainQuery {
  origins: string[];
  /** Powrót na dowolne z lotnisk wylotu. */
  mixAirports: boolean;
  /** 2–3 miasta (kody lotnisk). */
  stops: string[];
  /** Kolejność dowolna (sprawdzamy wszystkie) albo jak podano. */
  anyOrder: boolean;
  from: string;
  to: string;
  minNights: number;
  maxNights: number;
}

/**
 * Najtańsze trasy przez podane miasta: dla każdego dnia wylotu najtańszy łańcuch, potem najlepsze dni
 * (co najmniej 3 dni odstępu między propozycjami).
 */
export function multiCity(home: Calendars, pairs: Calendars, q: ChainQuery, limit = 8): Itinerary[] {
  const orders = q.anyOrder ? permutations(q.stops) : [q.stops];
  const bestByDay = new Map<string, Itinerary>();
  for (const order of orders) {
    for (const o of q.origins) {
      const first = home.get(`${o}-${order[0]}`);
      if (!first) continue;
      const homes = q.mixAirports ? q.origins : [o];
      for (const f0 of first.values()) {
        if (f0.date < q.from || f0.date > q.to) continue;
        // przeszukiwanie w głąb: kolejne odcinki po minNights..maxNights nocach
        const walk = (i: number, legs: Fare[], nights: number[]) => {
          const at = order[i];
          const prev = legs[legs.length - 1];
          for (let n = q.minNights; n <= q.maxNights; n++) {
            const date = addDays(prev.date, n);
            if (i === order.length - 1) {
              for (const h of homes) {
                const r = home.get(`${at}-${h}`)?.get(date);
                if (!r) continue;
                const all = [...legs, r];
                const total = Math.round(all.reduce((a, x) => a + x.price, 0));
                const cur = bestByDay.get(f0.date);
                if (!cur || total < cur.total) bestByDay.set(f0.date, { stops: order, nights: [...nights, n], legs: all.map(leg), total });
              }
            } else {
              const next = pairs.get(`${at}-${order[i + 1]}`)?.get(date);
              if (next) walk(i + 1, [...legs, next], [...nights, n]);
            }
          }
        };
        walk(0, [f0], []);
      }
    }
  }
  const sorted = [...bestByDay.values()].sort((a, b) => a.total - b.total);
  const out: Itinerary[] = [];
  for (const it of sorted) {
    if (out.length >= limit) break;
    if (out.some((x) => Math.abs(Date.parse(x.legs[0].date) - Date.parse(it.legs[0].date)) < 3 * 864e5)) continue;
    out.push(it);
  }
  return out;
}

/**
 * Gotowe propozycje: dla każdego lotu między kierunkami (A → B) najtańsza wycieczka dom → A → B → dom
 * (2–4 noce w każdym mieście). Najtańsze na górze, każda para miast raz.
 */
export function chainIdeas(home: Calendars, pairs: Calendars, origins: string[], from: string, to: string, limit = 24): Itinerary[] {
  const out: Itinerary[] = [];
  for (const key of pairs.keys()) {
    const [a, b] = key.split('-');
    const best = multiCity(home, pairs, { origins, mixAirports: true, stops: [a, b], anyOrder: false, from, to, minNights: 2, maxNights: 4 }, 1)[0];
    if (best) out.push(best);
  }
  out.sort((x, y) => x.total - y.total);
  // A → B i B → A to ta sama para miast — zostawiamy tańszą
  const seen = new Set<string>();
  return out.filter((x) => {
    const k = [...x.stops].sort().join('-');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, limit);
}

export interface MeetPart {
  /** Lotnisko wylotu i powrotu tej osoby (grupy). */
  origin: string;
  backTo: string;
  out: ChainLeg;
  back: ChainLeg;
  price: number;
}

export interface MeetUp {
  dest: string;
  outDate: string;
  backDate: string;
  nights: number;
  parts: MeetPart[];
  /** Suma za wszystkie osoby (po jednej z każdej grupy). */
  total: number;
}

export interface MeetQuery {
  /** Lotniska każdej z osób (grup), np. [["KTW","KRK"], ["WRO"]]. */
  groups: string[][];
  from: string;
  to: string;
  minNights: number;
  maxNights: number;
  countries?: string[];
}

/**
 * Wspólny kierunek: ten sam dzień przylotu i wylotu dla wszystkich, każdy ze swojego lotniska
 * (przy kilku lotniskach w grupie — najtańsze, także z powrotem na inne). Jeden najlepszy termin na kierunek.
 */
export function meetUp(cal: Calendars, q: MeetQuery, countryOf: (code: string) => string, limit = 40): MeetUp[] {
  const dests = new Set<string>();
  for (const key of cal.keys()) {
    const [o, d] = key.split('-');
    if (q.groups.some((g) => g.includes(o)) && !q.groups.some((g) => g.includes(d))) dests.add(d);
  }
  const res: MeetUp[] = [];
  for (const d of dests) {
    if (q.countries?.length && !q.countries.includes(countryOf(d))) continue;
    // każda grupa musi mieć lot tam i z powrotem
    if (!q.groups.every((g) => g.some((o) => cal.has(`${o}-${d}`)) && g.some((o) => cal.has(`${d}-${o}`)))) continue;
    let best: MeetUp | null = null;
    for (let day = q.from; day <= q.to; day = addDays(day, 1)) {
      // najtańszy wylot każdej grupy tego dnia
      const outs = q.groups.map((g) => {
        let f: Fare | undefined;
        for (const o of g) {
          const x = cal.get(`${o}-${d}`)?.get(day);
          if (x && (!f || x.price < f.price)) f = x;
        }
        return f;
      });
      if (outs.some((f) => !f)) continue;
      for (let n = q.minNights; n <= q.maxNights; n++) {
        const back = addDays(day, n);
        const parts: MeetPart[] = [];
        let ok = true;
        for (let i = 0; i < q.groups.length; i++) {
          let r: Fare | undefined;
          for (const h of q.groups[i]) {
            const x = cal.get(`${d}-${h}`)?.get(back);
            if (x && (!r || x.price < r.price)) r = x;
          }
          if (!r) {
            ok = false;
            break;
          }
          const o = outs[i]!;
          parts.push({ origin: o.origin, backTo: r.dest, out: leg(o), back: leg(r), price: Math.round(o.price + r.price) });
        }
        if (!ok) continue;
        const total = parts.reduce((a, p) => a + p.price, 0);
        if (!best || total < best.total) best = { dest: d, outDate: day, backDate: back, nights: n, parts, total };
      }
    }
    if (best) res.push(best);
  }
  return res.sort((a, b) => a.total - b.total).slice(0, limit);
}
