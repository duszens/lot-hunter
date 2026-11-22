/**
 * „Opisz wyjazd”: zamiana zwykłego zdania na filtry, bez AI — proste reguły dla polskich sformułowań.
 * Np. „ciepło w lutym do 500 zł na 4 dni z Katowic” → miesiąc luty, od 22°C, do 500 zł, 3 noce, z KTW.
 */
import { addDays } from './dates.ts';

export interface NlContext {
  today: string;
  destinations: { code: string; city: string; countryCode: string }[];
  countries: { code: string; name: string }[];
}

/** Pola zgodne z filtrami strony (web/src/lib/query.ts). */
export interface NlPatch {
  origins?: string[];
  tripType?: 'return' | 'oneway' | 'openjaw';
  month?: string;
  minNights?: number;
  maxNights?: number;
  maxPrice?: number | null;
  budget?: number | null;
  minTemp?: number | null;
  minSea?: number | null;
  maxLeave?: number | null;
  weekendOnly?: boolean;
  countries?: string[];
  dest?: string;
  sort?: 'price' | 'score' | 'date' | 'full';
  soon?: boolean;
  maxFlight?: number | null;
}

export interface NlResult {
  patch: NlPatch;
  /** Co zrozumieliśmy (do pokazania jako etykiety). */
  understood: string[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/(\d)\s*[-–]\s*(\d)/g, '$1 do $2')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const MONTHS: [RegExp, number, string][] = [
  [/\bstycz/, 0, 'styczeń'],
  [/\blut(y|ym|ego)?\b/, 1, 'luty'],
  [/\bmar(zec|cu|ca)\b/, 2, 'marzec'],
  [/\bkwie(cien|tniu|tnia)\b/, 3, 'kwiecień'],
  [/\bmaj(u|a)?\b/, 4, 'maj'],
  [/\bczerw(iec|cu|ca)\b/, 5, 'czerwiec'],
  [/\blip(iec|cu|ca)\b/, 6, 'lipiec'],
  [/\bsierp(ien|niu|nia)\b/, 7, 'sierpień'],
  [/\bwrze(sien|sniu|snia)\b/, 8, 'wrzesień'],
  [/\bpazdziernik/, 9, 'październik'],
  [/\blistopad/, 10, 'listopad'],
  [/\bgrud(zien|niu|nia)\b/, 11, 'grudzień'],
];

/** Lotniska wylotu: „z <nazwa>” (odmiany) albo sam kod. */
const ORIGINS: [string, string, string][] = [
  ['katowic\\w*|ktw|pyrzowic\\w*', 'KTW', 'z Katowic'],
  ['krakow\\w*|krk|balic\\w*', 'KRK', 'z Krakowa'],
  ['wroclaw\\w*|wro', 'WRO', 'z Wrocławia'],
  ['ostraw\\w*|osr', 'OSR', 'z Ostrawy'],
  ['rzeszow\\w*|rze', 'RZE', 'z Rzeszowa'],
  ['wiedn\\w*|wieden|vie', 'VIE', 'z Wiednia'],
  ['budapeszt\\w*|bud', 'BUD', 'z Budapesztu'],
  ['prag\\w*|prg', 'PRG', 'z Pragi'],
  ['berlin\\w*|ber', 'BER', 'z Berlina'],
];

/** Rdzeń nazwy do dopasowania odmian („Hiszpania” → „hiszpan” pasuje do „Hiszpanii”). */
const stem = (name: string) => {
  const n = norm(name);
  return n.length <= 4 ? n : n.slice(0, Math.max(4, n.length - 2));
};

const plNum = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;

export function parseTrip(text: string, ctx: NlContext): NlResult {
  let t = ` ${norm(text)} `;
  const patch: NlPatch = {};
  const understood: string[] = [];
  const take = (re: RegExp) => {
    const m = t.match(re);
    if (m) t = t.replace(m[0], ' ');
    return m;
  };

  // lotniska wylotu (przed miastami docelowymi — „z Krakowa” to nie kierunek)
  const origins: string[] = [];
  for (const [alt, code, label] of ORIGINS) {
    const m = t.match(new RegExp(`\\b(z|ze|od) (${alt})\\b`));
    if (m) {
      t = t.replace(m[0], ' ');
      origins.push(code);
      understood.push(label);
    }
  }
  if (origins.length) patch.origins = origins;

  // długość lotu: „do 3 h lotu”, „max 2,5 godziny lotu”, „krótki lot”
  {
    const f = take(/\b(?:do|max|maks\w*|najwyzej|ponizej)?\s*(\d)(?: (5))?\s*(?:h|godz\w*)\s*(?:lotu|lecenia|w powietrzu)\b/);
    if (f) {
      patch.maxFlight = Number(f[1]) * 60 + (f[2] ? 30 : 0);
      understood.push(`do ${f[1]}${f[2] ? ',5' : ''} h lotu`);
    } else if (take(/\bkrotki\w* lot\w*\b|\bblisko\b/)) {
      patch.maxFlight = 120;
      understood.push('do 2 h lotu');
    }
  }

  // czas: ostatnia chwila, miesiąc
  if (take(/\b(ostatnia chwila|last minute|na juz|jutro|pojutrze|w tym tygodniu|najblizsze dni)\b/)) {
    patch.soon = true;
    understood.push('ostatnia chwila (7 dni)');
  }
  for (const [re, m, label] of MONTHS) {
    if (take(re)) {
      const y = Number(ctx.today.slice(0, 4));
      const cur = Number(ctx.today.slice(5, 7)) - 1;
      const year = m < cur ? y + 1 : y;
      patch.month = `${year}-${String(m + 1).padStart(2, '0')}`;
      understood.push(`${label} ${year}`);
      break;
    }
  }

  // długość: noce, dni, tydzień, weekend
  let m = take(/\b(\d{1,2})\s*(?:-|do)\s*(\d{1,2})\s*(noc\w*|dni|dzien)\b/);
  if (m) {
    const nights = /noc/.test(m[3]) ? 0 : 1;
    patch.minNights = Math.max(1, Number(m[1]) - nights);
    patch.maxNights = Math.max(patch.minNights, Number(m[2]) - nights);
  } else if ((m = take(/\b(\d{1,2})\s*(noc\w*|dni|dzien|dnia)\b(?! urlop)/))) {
    const n = Math.max(1, Number(m[1]) - (/noc/.test(m[2]) ? 0 : 1));
    patch.minNights = n;
    patch.maxNights = n;
  } else if (take(/\b(2|dwa) tygodnie\b/)) {
    patch.minNights = 12;
    patch.maxNights = 15;
  } else if (take(/\btydzien\b|\btygodni\w*\b/)) {
    patch.minNights = 6;
    patch.maxNights = 8;
  }
  if (take(/\b(dlugi )?weekend\w*\b/)) {
    patch.weekendOnly = true;
    patch.minNights ??= 1;
    patch.maxNights ??= 4;
    understood.push('weekend');
  }
  if (patch.minNights != null && !patch.weekendOnly) {
    understood.push(
      patch.minNights === patch.maxNights
        ? `${patch.minNights} ${plNum(patch.minNights, 'noc', 'noce', 'nocy')}`
        : `${patch.minNights}–${patch.maxNights} nocy`,
    );
  }

  // urlop
  if (take(/\bbez (brania )?urlopu\b/)) {
    patch.maxLeave = 0;
    understood.push('bez urlopu');
  } else if ((m = take(/\b(\d{1,2})\s*(dni|dzien|dnia) urlopu\b/))) {
    patch.maxLeave = Number(m[1]);
    understood.push(`do ${m[1]} dni urlopu`);
  }

  // pieniądze: budżet na wszystko albo cena lotów
  if ((m = take(/\b(budzet|wszystko|z hotelem|z noclegiem|calosc\w*)\b[^0-9]{0,20}(\d{2,5})\s*(zl|pln|zlotych)?\b/))) {
    patch.budget = Number(m[2]);
    understood.push(`budżet ${m[2]} zł na osobę`);
  } else if ((m = take(/\b(do|max|maks\w*|ponizej|najwyzej)\s*(\d{2,5})\s*(zl|pln|zlotych)?\b/)) || (m = take(/\b()(\d{2,5})\s*(zl|pln|zlotych)\b/))) {
    patch.maxPrice = Number(m[2]);
    understood.push(`loty do ${m[2]} zł`);
  }

  // pogoda i morze
  if ((m = take(/\b(?:od |min |minimum )?(\d{2})\s*(?:stopni\w*|st|c)\b/))) {
    patch.minTemp = Number(m[1]);
    understood.push(`od ${m[1]}°C`);
  } else if (take(/\b(upal\w*|goraco|gorac\w*|skwar\w*)\b/)) {
    patch.minTemp = 28;
    understood.push('upał (od 28°C)');
  } else if (take(/\b(cieplo|ciepl\w*|slonce|slonc\w*)\b/)) {
    patch.minTemp = 20;
    understood.push('ciepło (od 20°C)');
  }
  if (take(/\b(plaz\w*|morz\w*|kapiel\w*|kapac\w*|plywa\w*)\b/)) {
    patch.minSea = 21;
    understood.push('kąpiel w morzu (od 21°C)');
  }

  // rodzaj wyjazdu i kolejność
  if (take(/\b(w jedna strone|bez powrotu)\b/)) {
    patch.tripType = 'oneway';
    understood.push('w jedną stronę');
  } else if (take(/\b(objazd\w*|dwa miasta)\b/)) {
    patch.tripType = 'openjaw';
    understood.push('objazdówka');
  }
  if (take(/\b(tanio|najtaniej|najtansz\w*|budzetow\w*)\b/)) {
    patch.sort = 'price';
    understood.push('od najtańszych');
  }

  // kraj albo miasto
  const countries = ctx.countries.filter((c) => {
    const words = norm(c.name).split(' ');
    const re = new RegExp(`\\b${words.map((w) => stem(w)).join('\\w* ')}`);
    return re.test(t);
  });
  const extraCountries: [RegExp, string][] = [
    [/\b(anglii|anglia|angli\w*|uk|wysp\w* brytyjsk\w*)\b/, 'gb'],
    [/\b(kanar\w*)\b/, 'es'],
  ];
  const cc = new Set(countries.map((c) => c.code));
  for (const [re, code] of extraCountries) if (re.test(t) && ctx.countries.some((c) => c.code === code)) cc.add(code);
  if (cc.size) {
    patch.countries = [...cc];
    understood.push(ctx.countries.filter((c) => cc.has(c.code)).map((c) => c.name).join(', '));
  } else {
    // miasto: najdłuższe dopasowanie nazwy
    const hits = ctx.destinations
      .filter((d) => norm(d.city).length >= 3 && new RegExp(`\\b${stem(d.city)}`).test(t))
      .sort((a, b) => norm(b.city).length - norm(a.city).length);
    if (hits.length) {
      patch.dest = hits[0].code;
      understood.push(hits[0].city);
    }
  }
  return { patch, understood };
}

/** Zakres dat „ostatniej chwili”: od jutra przez 7 dni. */
export const soonRange = (today: string) => ({ from: addDays(today, 1), to: addDays(today, 7) });
