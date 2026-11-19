/**
 * Przesiadki „zrób to sam”: dwa osobne bilety, np. Katowice → Alicante + Alicante → Tenerife.
 * Z kalendarzy najtańszych lotów składamy wirtualne trasy „z przesiadką” (najtańsza kombinacja na dzień),
 * a potem silnik okazji traktuje je jak zwykłe trasy (typowa cena, rabat, ocena).
 *
 * Bezpieczny czas na przesiadkę przy osobnych biletach: co najmniej 3 h (wyjście, ewentualny bagaż,
 * ponowna kontrola bezpieczeństwa), najwyżej 23 h (przesiadka z noclegiem). Lotniska przesiadkowe są w strefie
 * Schengen, więc bez kontroli paszportowej.
 */
import { addDays } from './dates.ts';
import type { Airport, Calendars, Fare } from './engine.ts';

export const MIN_LAYOVER_MIN = 180;
export const MAX_LAYOVER_MIN = 23 * 60;
/** Droga przez lotnisko przesiadkowe najwyżej o tyle dłuższa od lotu bezpośredniego (Katowice → Alicante → Hamburg odpada). */
export const MAX_DETOUR = 1.35;
/** Przy wyborze kombinacji każda godzina czekania ponad 4 h „kosztuje” 10 zł — krótsza przesiadka wygrywa przy podobnej cenie. */
const waitPenalty = (f: Fare) => Math.max(0, (f.via?.layoverMin ?? 0) - 240) / 6;

const km = (a: Airport | undefined, b: Airport | undefined) => {
  if (a?.lat == null || a.lon == null || b?.lat == null || b.lon == null) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Dwa odcinki przesiadki. */
export interface Via {
  hub: string;
  /** Czas na przesiadkę (minuty). */
  layoverMin: number;
  first: Fare;
  second: Fare;
}

const minutes = (local: string) => Date.parse(`${local.slice(0, 16)}:00Z`) / 60e3;

function combine(first: Fare, second: Fare, layoverMin: number): Fare {
  const sumOr = (a: number | null | undefined, b: number | null | undefined, fa: number, fb: number) =>
    a == null && b == null ? null : (a ?? fa) + (b ?? fb);
  const firsts = [first.firstSeen, second.firstSeen].filter((x): x is string => Boolean(x)).sort();
  return {
    provider: 'diy',
    origin: first.origin,
    dest: second.dest,
    date: first.date,
    depTime: first.depTime,
    arrTime: second.arrTime,
    price: Math.round((first.price + second.price) * 100) / 100,
    prevPrice: sumOr(first.prevPrice, second.prevPrice, first.price, second.price),
    carrier: first.carrier === second.carrier ? first.carrier : [first.carrier, second.carrier].filter(Boolean).join(' + '),
    link: null,
    minSeen: (first.minSeen ?? first.price) + (second.minSeen ?? second.price),
    // historia tej kombinacji zaczyna się, gdy znamy oba odcinki
    firstSeen: firsts.length === 2 ? firsts[1] : null,
    via: { hub: first.dest, layoverMin, first, second },
  };
}

/** Najlepsza przesiadka startująca lotem `f1`: drugi odcinek tego samego albo następnego dnia. */
function bestSecond(f1: Fare, next: Map<string, Fare>): Fare | null {
  if (!f1.arrTime) return null;
  let best: Fare | null = null;
  for (const day of [f1.date, addDays(f1.date, 1)]) {
    const f2 = next.get(day);
    if (!f2?.depTime) continue;
    const gap = minutes(f2.depTime) - minutes(f1.arrTime);
    if (gap < MIN_LAYOVER_MIN || gap > MAX_LAYOVER_MIN) continue;
    const c = combine(f1, f2, gap);
    if (!best || c.price + waitPenalty(c) < best.price + waitPenalty(best)) best = c;
  }
  return best;
}

/**
 * Wirtualne trasy z przesiadką: origin → hub → kierunek i kierunek → hub → origin, tylko do kierunków bez lotu
 * bezpośredniego z żadnego z naszych lotnisk (także do tego samego miasta, np. innego lotniska w Londynie),
 * bez lotnisk w Polsce i bez dużych objazdów. Klucz i format jak w zwykłych kalendarzach.
 */
export function buildConnections(cal: Calendars, origins: string[], airports: Map<string, Airport>): Calendars {
  const home = new Set(origins);
  const direct = new Set<string>();
  for (const key of cal.keys()) {
    const [o, d] = key.split('-');
    if (home.has(o)) direct.add(d);
  }
  const directCities = new Set([...direct].map((c) => airports.get(c)?.city).filter(Boolean));
  const homeCountries = new Set(origins.map((o) => airports.get(o)?.countryCode).filter(Boolean));
  // odcinki z/do lotnisk przesiadkowych: trasy, których żaden koniec nie jest naszym lotniskiem
  const fromHub = new Map<string, string[]>(); // hub → kierunki
  for (const key of cal.keys()) {
    const [h, x] = key.split('-');
    if (home.has(h) || home.has(x) || direct.has(x) || !direct.has(h)) continue;
    const ap = airports.get(x);
    if (!ap || directCities.has(ap.city) || homeCountries.has(ap.countryCode)) continue;
    fromHub.set(h, [...(fromHub.get(h) ?? []), x]);
  }
  // objazd: (o → hub) + (hub → x) nie dłużej niż MAX_DETOUR × (o → x)
  const detourOk = (o: string, hub: string, x: string) => {
    const [a, b, c] = [km(airports.get(o), airports.get(hub)), km(airports.get(hub), airports.get(x)), km(airports.get(o), airports.get(x))];
    return a != null && b != null && c != null && a + b <= MAX_DETOUR * c;
  };

  const out: Calendars = new Map();
  const put = (f: Fare | null) => {
    if (!f) return;
    const key = `${f.origin}-${f.dest}`;
    const m = out.get(key) ?? new Map<string, Fare>();
    out.set(key, m);
    const cur = m.get(f.date);
    if (!cur || f.price + waitPenalty(f) < cur.price + waitPenalty(cur)) m.set(f.date, f);
  };

  for (const [hub, dests] of fromHub) {
    for (const o of origins) {
      const toHub = cal.get(`${o}-${hub}`);
      const fromHubHome = cal.get(`${hub}-${o}`);
      for (const x of dests) {
        if (!detourOk(o, hub, x)) continue;
        // tam: o → hub → x
        const second = cal.get(`${hub}-${x}`);
        if (toHub && second) for (const f1 of toHub.values()) put(bestSecond(f1, second));
        // z powrotem: x → hub → o
        const first = cal.get(`${x}-${hub}`);
        if (first && fromHubHome) for (const f1 of first.values()) put(bestSecond(f1, fromHubHome));
      }
    }
  }
  return out;
}
