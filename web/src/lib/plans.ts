/**
 * Planer podróży: zapisane plany (w przeglądarce), plan dnia po dniu, koszty, lista rzeczy przed wyjazdem
 * i udostępnianie planu linkiem (plan skompresowany w adresie po #, nie trafia na serwer).
 */
import { addDays, diffDays } from '../../../shared/dates';
import { COUNTRY_INFO, flightCo2Kg, mszUrl } from '../../../shared/travel-info';
import { BAG_OPTIONS } from '../../../shared/trip';
import type { Deal } from './api';
import type { RichSight } from './sights';

export interface PlanItem {
  id: string;
  /** Miejsce z przewodnika (id) albo własna notatka. */
  sight?: string;
  text?: string;
  done?: boolean;
}

export interface ExtraCost {
  id: string;
  label: string;
  amount: number;
  /** true = na osobę, false = za całą grupę. */
  perPerson: boolean;
}

export interface Plan {
  v: 1;
  id: string;
  created: string;
  updated: string;
  deal: Deal;
  people: number;
  bag: (typeof BAG_OPTIONS)[number]['id'];
  /** Wybrany hotel (indeks w deal.hotel.offers) albo null = bez hotelu z listy. */
  hotelIdx: number | null;
  /** Data (YYYY-MM-DD) → punkty dnia. */
  days: Record<string, PlanItem[]>;
  extras: ExtraCost[];
  checked: string[];
  notes: string;
}

const KEY = 'lot-hunter:plans';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function loadPlans(): Plan[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Plan[]) : [];
    return Array.isArray(list) ? list.filter((p) => p?.v === 1 && p.deal) : [];
  } catch {
    return [];
  }
}

export function savePlans(plans: Plan[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(plans));
    return true;
  } catch {
    return false;
  }
}

export function upsertPlan(plan: Plan) {
  const list = loadPlans().filter((p) => p.id !== plan.id);
  list.unshift({ ...plan, updated: new Date().toISOString() });
  savePlans(list.slice(0, 30));
}

export function deletePlan(id: string) {
  savePlans(loadPlans().filter((p) => p.id !== id));
}

/** Okazja → nowy plan (hotel: najtańszy z listy, jeśli jest). */
export function newPlan(deal: Deal, people: number, bag: Plan['bag']): Plan {
  const now = new Date().toISOString();
  return {
    v: 1,
    id: uid(),
    created: now,
    updated: now,
    deal: trimDeal(deal),
    people,
    bag,
    hotelIdx: deal.hotel?.offers.length ? 0 : null,
    days: {},
    extras: [],
    checked: [],
    notes: '',
  };
}

/** Kopia okazji bez zbędnych danych (krótszy zapis i link). */
function trimDeal(d: Deal): Deal {
  return { ...d, hotel: d.hotel ? { ...d.hotel, offers: d.hotel.offers.slice(0, 8) } : null };
}

/* ---------- udostępnianie ---------- */

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Plan → fragment adresu (#p=…). Bez notatek prywatnych? — notatki też, bo to część planu. */
export async function encodePlan(plan: Plan): Promise<string> {
  const share = { ...plan, deal: { ...plan.deal, hotel: plan.deal.hotel ? { ...plan.deal.hotel, offers: plan.deal.hotel.offers.slice(0, 4) } : null } };
  const json = new TextEncoder().encode(JSON.stringify(share));
  if (typeof CompressionStream !== 'undefined') return `z${b64url(await pipe(json, new CompressionStream('deflate-raw')))}`;
  return `j${b64url(json)}`;
}

export async function decodePlan(code: string): Promise<Plan | null> {
  try {
    const bytes = fromB64url(code.slice(1));
    const json = code[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
    const p = JSON.parse(new TextDecoder().decode(json)) as Plan;
    return p?.v === 1 && p.deal ? p : null;
  } catch {
    return null;
  }
}

/* ---------- dni pobytu ---------- */

export interface DayInfo {
  date: string;
  index: number;
  /** Godziny do zwiedzania (8:00–22:00, po odliczeniu przylotu/wyjazdu na lotnisko). */
  hours: number;
  first: boolean;
  last: boolean;
}

const minutesOf = (local: string | null | undefined) => (local && local.length >= 16 ? Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16)) : null);

/** Dni na miejscu: od dnia przylotu do dnia odlotu, z godzinami na zwiedzanie. */
export function tripDays(d: Deal): DayInfo[] {
  if (!d.inbound) return [];
  const arrival = d.onSite?.arrival ?? d.outbound.arrTime ?? `${d.outbound.date}T12:00`;
  const departure = d.onSite?.departure ?? d.inbound.depTime ?? `${d.inbound.date}T18:00`;
  const start = arrival.slice(0, 10);
  const end = departure.slice(0, 10);
  const n = Math.max(0, diffDays(start, end));
  const transfer = d.cityTransfer?.minutes ?? 40;
  const out: DayInfo[] = [];
  for (let i = 0; i <= n; i++) {
    const date = addDays(start, i);
    let from = 8 * 60;
    let to = 22 * 60;
    if (i === 0) from = Math.max(from, (minutesOf(arrival) ?? 12 * 60) + 30 + transfer);
    if (i === n) to = Math.min(to, (minutesOf(departure) ?? 18 * 60) - 120 - transfer);
    out.push({ date, index: i, hours: Math.max(0, Math.round(((to - from) / 60) * 2) / 2), first: i === 0, last: i === n });
  }
  return out;
}

/** Godzina "HH:MM" przesunięta o minuty (w obrębie doby, bez zmiany daty). */
export const shiftTime = (local: string | null, min: number) => {
  const m = minutesOf(local);
  if (m == null) return null;
  const t = (((m + min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/* ---------- automatyczny plan ---------- */

const kmBetween = (a: { lat?: number; lon?: number } | null | undefined, b: { lat?: number; lon?: number } | null | undefined) => {
  if (a?.lat == null || a.lon == null || b?.lat == null || b.lon == null) return 3;
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * Rozkłada atrakcje na dni: kolejność z przewodnika = priorytet, dzień wypełniany miejscami położonymi blisko
 * siebie (najbliższy sąsiad), w limicie godzin dnia. Wycieczka jednodniowa tylko na pełny dzień, gdy pobyt ma
 * co najmniej 3 dni, i najwyżej jedna.
 */
export function autoPlan(days: DayInfo[], sights: RichSight[], keep: Record<string, PlanItem[]>): Record<string, PlanItem[]> {
  const used = new Set(Object.values(keep).flatMap((items) => items.map((i) => i.sight).filter(Boolean) as string[]));
  const pool = sights.filter((s) => !used.has(s.id));
  const out: Record<string, PlanItem[]> = {};
  const fullDays = days.filter((d) => d.hours >= 12).length;
  let tripUsed = false;
  for (const day of days) {
    const items = [...(keep[day.date] ?? [])];
    let left = day.hours - items.reduce((s, i) => s + (sights.find((x) => x.id === i.sight)?.hours ?? 0.5), 0);
    const take = (s: RichSight) => {
      items.push({ id: uid(), sight: s.id });
      pool.splice(pool.indexOf(s), 1);
      left -= s.hours + 0.5; // + dojście
    };
    if (left >= 12 && fullDays >= 3 && !tripUsed && !day.first && !day.last) {
      const trip = pool.find((s) => s.kind === 'wycieczka' && s.hours <= left);
      if (trip && items.length === 0) {
        take(trip);
        tripUsed = true;
        out[day.date] = items;
        continue;
      }
    }
    let last: RichSight | null = null;
    for (;;) {
      const fits = pool.filter((s) => s.kind !== 'wycieczka' && s.hours <= left);
      if (!fits.length || left < 1) break;
      const from: RichSight | null = last;
      // blisko poprzedniego miejsca, ale z uwzględnieniem priorytetu z przewodnika (0,8 km „kary” za każdą pozycję niżej)
      const rank = (x: RichSight) => sights.indexOf(x) * 0.8;
      const next: RichSight = from ? fits.reduce((a, b) => (kmBetween(from.w, b.w) + rank(b) < kmBetween(from.w, a.w) + rank(a) ? b : a)) : fits[0];
      // daleko od reszty dnia (ponad 15 km) — zostaw na inny dzień
      if (last && kmBetween(last.w, next.w) > 15) break;
      take(next);
      last = next;
    }
    out[day.date] = items;
  }
  return out;
}

/* ---------- koszty ---------- */

export interface PlanCost {
  rows: { label: string; perPerson: number; estimate?: boolean }[];
  extras: { label: string; total: number }[];
  perPerson: number;
  total: number;
}

export function planCost(p: Plan): PlanCost {
  const d = p.deal;
  const c = d.cost;
  const people = p.people;
  const rooms = Math.ceil(people / 2);
  const offer = p.hotelIdx != null ? d.hotel?.offers[p.hotelIdx] : undefined;
  const legs = d.inbound ? 2 : 1;
  const bag = (BAG_OPTIONS.find((b) => b.id === p.bag)?.cost ?? 0) * legs;
  const rows: PlanCost['rows'] = [{ label: 'Loty', perPerson: d.price }];
  if (bag) rows.push({ label: 'Bagaż', perPerson: bag, estimate: true });
  if (c?.transfer) rows.push({ label: 'Dojazd na lotnisko i z lotniska', perPerson: c.transfer, estimate: true });
  if (c?.cityTransfer) rows.push({ label: 'Z lotniska do miasta i z powrotem', perPerson: c.cityTransfer, estimate: true });
  if (offer) rows.push({ label: `Nocleg: ${offer.name}`, perPerson: (offer.total * rooms) / people, estimate: !d.hotel?.exact });
  if (c?.spending) rows.push({ label: 'Wydatki na miejscu', perPerson: c.spending, estimate: true });
  const extras = p.extras.map((e) => ({ label: e.label || 'Inny koszt', total: e.perPerson ? e.amount * people : e.amount }));
  const base = rows.reduce((s, r) => s + r.perPerson, 0);
  const extraTotal = extras.reduce((s, e) => s + e.total, 0);
  return { rows, extras, perPerson: base + extraTotal / people, total: base * people + extraTotal };
}

/* ---------- lista rzeczy przed wyjazdem ---------- */

export interface CheckItem {
  id: string;
  group: string;
  text: string;
  link?: { href: string; label: string };
}

export function checklist(p: Plan, forecastMax: number | null): CheckItem[] {
  const d = p.deal;
  const cc = d.destination.countryCode;
  const info = COUNTRY_INFO[cc];
  const items: CheckItem[] = [];
  const add = (group: string, id: string, text: string, link?: CheckItem['link']) => items.push({ id, group, text, link });
  const msz = { href: mszUrl(cc), label: 'MSZ: informacje dla podróżujących' };

  // dokumenty
  if (info?.doc === 'passport') add('Dokumenty', 'doc', 'Paszport (sprawdź datę ważności)', msz);
  else add('Dokumenty', 'doc', 'Dowód osobisty albo paszport — ważny', msz);
  if (info?.docNote) add('Dokumenty', 'doc-extra', `Też: ${info.docNote}`, msz);
  if (!info?.roaming) add('Dokumenty', 'odyseusz', 'Sprawdź aktualne ostrzeżenia MSZ i zarejestruj podróż w systemie Odyseusz (konsul wie, że jesteś na miejscu)', { href: 'https://odyseusz.msz.gov.pl', label: 'Odyseusz' });
  if (info?.ehic) add('Dokumenty', 'ehic', 'Karta EKUZ (bezpłatna, z NFZ) — leczenie na zasadach jak miejscowi');
  add('Dokumenty', 'insurance', info?.ehic ? 'Ubezpieczenie turystyczne (EKUZ nie pokrywa wszystkiego, np. transportu do Polski)' : 'Ubezpieczenie turystyczne z kosztami leczenia — poza UE konieczne');

  // bilety i rezerwacje
  if (d.bookLink) add('Rezerwacje', 'book-flight', 'Kup bilety lotnicze', { href: d.bookLink, label: 'Rezerwacja' });
  const offer = p.hotelIdx != null ? d.hotel?.offers[p.hotelIdx] : undefined;
  if (offer) add('Rezerwacje', 'book-hotel', `Zarezerwuj nocleg: ${offer.name}`, { href: offer.url, label: 'Hotel' });
  else if (d.hotelLinks[0]) add('Rezerwacje', 'book-hotel', 'Zarezerwuj nocleg', { href: d.hotelLinks[0].url, label: d.hotelLinks[0].label });
  add('Rezerwacje', 'checkin-out', `Odprawa online przed wylotem ${d.outbound.date.slice(8)}.${d.outbound.date.slice(5, 7)} — u tanich linii bezpłatna zwykle od 24 h przed lotem`);
  if (d.inbound) add('Rezerwacje', 'checkin-back', `Odprawa online na powrót ${d.inbound.date.slice(8)}.${d.inbound.date.slice(5, 7)}`);
  add('Rezerwacje', 'boarding', 'Karty pokładowe w telefonie (aplikacja linii) albo wydrukowane');

  // bagaż
  const bag = BAG_OPTIONS.find((b) => b.id === p.bag);
  add('Bagaż', 'bag', bag?.id === 'none' ? 'Mały plecak pod siedzenie (Ryanair: 40 × 30 × 20 cm)' : bag?.id === 'cabin' ? 'Walizka kabinowa 10 kg — wykup przy rezerwacji (później drożej)' : 'Bagaż rejestrowany 20 kg — wykup przy rezerwacji');
  add('Bagaż', 'liquids', 'Płyny w bagażu podręcznym: pojemniki do 100 ml w przezroczystej torebce');

  // pakowanie wg pogody
  const tmax = forecastMax ?? d.weather?.tmax ?? null;
  if (tmax != null && tmax < 10) add('Pakowanie', 'warm', 'Ciepła kurtka, czapka i rękawiczki');
  else if (tmax != null && tmax < 18) add('Pakowanie', 'layers', 'Kurtka i sweter — wieczory bywają chłodne');
  if (tmax != null && tmax >= 25) add('Pakowanie', 'sun', 'Krem z filtrem, okulary przeciwsłoneczne, nakrycie głowy');
  if ((d.weather?.rainDays ?? 0) >= 8) add('Pakowanie', 'rain', 'Parasol albo kurtka przeciwdeszczowa');
  if (d.weather?.sea != null && d.weather.sea >= 20) add('Pakowanie', 'swim', 'Strój kąpielowy i ręcznik plażowy');
  add('Pakowanie', 'shoes', 'Wygodne buty do chodzenia (zwiedzanie to zwykle 10–20 tys. kroków dziennie)');
  add('Pakowanie', 'meds', 'Leki, które bierzesz na stałe, i podstawowa apteczka');

  // prąd, pieniądze, telefon
  if (info?.adapter) add('Na miejscu', 'plug', `Przejściówka do gniazdek (typ ${info.plugs})`);
  if (d.local?.fx && d.local.fx.currency !== 'EUR' && d.local.fx.currency !== 'PLN') add('Na miejscu', 'cash', `Waluta: ${d.local.fx.currency} — płać kartą w walucie lokalnej, odrzucaj przewalutowanie w terminalu`);
  else if (d.local?.fx) add('Na miejscu', 'cash', `Waluta: ${d.local.fx.currency} — przy płatności kartą wybieraj walutę lokalną, nie złote`);
  add('Na miejscu', 'roaming', info?.roaming === false ? 'Roaming poza UE bywa bardzo drogi — kup pakiet u operatora albo eSIM' : 'Roaming jak w Polsce (UE) — sprawdź limit danych w pakiecie');
  add('Na miejscu', 'maps', 'Mapa offline miasta w telefonie i adres hotelu zapisany w notatce');
  if (info?.left) add('Na miejscu', 'left', 'Ruch lewostronny — przechodząc przez ulicę, patrz najpierw w prawo');
  add('Na miejscu', 'sos', `Numer alarmowy: ${info?.emergency ?? '112'}`);
  return items;
}

/** Emisja CO₂ wyjazdu na osobę (kg, oba loty). */
export const tripCo2 = (d: Deal) => (d.distanceKm ? flightCo2Kg(d.distanceKm) * (d.inbound ? 2 : 1) : null);
