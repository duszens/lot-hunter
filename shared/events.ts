/**
 * Duże cykliczne wydarzenia w miastach docelowych (karnawały, jarmarki, festiwale). Daty liczone regułami —
 * orientacyjne (organizatorzy co roku podają dokładne), dlatego zawsze z dopiskiem „zwykle”.
 * Ręczna lista zamiast płatnych/kluczowanych API wydarzeń; uzupełniana w miarę potrzeb.
 */
import { addDays } from './dates.ts';
import { easter } from './holidays.ts';

export interface CityEvent {
  codes: string[];
  name: string;
  text: string;
  /** Wpływ na wyjazd: tłumy i wyższe ceny noclegów. */
  crowds?: boolean;
  /** Zakres dat w danym roku [od, do] (YYYY-MM-DD). */
  when: (year: number) => [string, string];
}

const md = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const fixed = (m1: number, d1: number, m2: number, d2: number) => (y: number): [string, string] => [md(y, m1, d1), md(y, m2, d2)];
const ash = (y: number) => addDays(easter(y), -46); // Środa Popielcowa
const dow = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** Pierwsza niedziela adwentu. */
const advent1 = (y: number) => {
  let d = md(y, 12, 24);
  while (dow(d) !== 0) d = addDays(d, -1);
  return addDays(d, -21);
};
const xmas = (codes: string[], name = 'Jarmark bożonarodzeniowy') => ({
  codes,
  name,
  text: 'Kramy z grzanym winem, pierniki i iluminacje — w weekendy tłoczno.',
  when: (y: number): [string, string] => [addDays(advent1(y), -9), md(y, 12, 23)],
});

export const EVENTS: CityEvent[] = [
  xmas(['VIE', 'PRG', 'BER', 'CGN', 'HAM', 'STR', 'MUC', 'SZG', 'BSL', 'LUX', 'BUD', 'BTS', 'ZAG', 'GDN', 'WAW', 'POZ', 'BRE', 'DTM', 'FMO', 'NRN', 'TLS', 'CRL', 'EDI', 'MAN', 'BHX', 'TRS', 'BLQ', 'TRN', 'LNZ', 'BRQ']),
  {
    codes: ['NUE'],
    name: 'Christkindlesmarkt',
    text: 'Najsłynniejszy jarmark świąteczny Niemiec na Hauptmarkt, od piątku przed adwentem do Wigilii.',
    crowds: true,
    when: (y) => [addDays(advent1(y), -2), md(y, 12, 24)],
  },
  { codes: ['RVN'], name: 'Sezon świąteczny w Laponii', text: 'Wioska Mikołaja w pełni, zorza i psie zaprzęgi — ceny noclegów najwyższe w roku.', crowds: true, when: fixed(12, 1, 12, 31) },
  { codes: ['EDI'], name: 'Hogmanay', text: 'Sylwester po szkocku: pochód z pochodniami, koncert pod zamkiem i fajerwerki.', crowds: true, when: (y) => [md(y, 12, 30), md(y + 1, 1, 1)] },
  { codes: ['FNC'], name: 'Sylwester na Maderze', text: 'Jeden z największych pokazów fajerwerków na świecie nad zatoką Funchal.', crowds: true, when: fixed(12, 30, 12, 31) },
  { codes: ['VCE', 'TSF'], name: 'Karnawał w Wenecji', text: 'Maski, kostiumy i bale w pałacach — przez ok. 10 dni przed Środą Popielcową.', crowds: true, when: (y) => [addDays(ash(y), -11), addDays(ash(y), -1)] },
  { codes: ['CGN', 'NRN'], name: 'Karnawał nadreński', text: 'Od „babskiego czwartku” do wtorku przed Popielcem — korowody (Rosenmontag) i przebrania w całym mieście.', crowds: true, when: (y) => [addDays(ash(y), -6), addDays(ash(y), -1)] },
  { codes: ['TFS', 'LPA'], name: 'Karnawał na Kanarach', text: 'Jeden z największych karnawałów świata (Santa Cruz de Tenerife, Las Palmas) — parady i nocne zabawy.', crowds: true, when: (y) => [addDays(ash(y), -14), addDays(ash(y), 4)] },
  { codes: ['BSL'], name: 'Basler Fasnacht', text: 'Trzy dni karnawału zaczynające się o 4 rano w poniedziałek po Popielcu (Morgestraich) — lista UNESCO.', crowds: true, when: (y) => [addDays(ash(y), 5), addDays(ash(y), 8)] },
  { codes: ['MLA'], name: 'Karnawał na Malcie', text: 'Parady platform i kostiumów w Valletcie przez pięć dni przed Popielcem.', when: (y) => [addDays(ash(y), -5), addDays(ash(y), -1)] },
  { codes: ['VNO'], name: 'Jarmark Kaziukowy', text: 'Wielki jarmark rękodzieła i palm wileńskich w okolicach św. Kazimierza (4 marca).', when: fixed(3, 1, 3, 5) },
  { codes: ['DUB', 'ORK', 'SNN', 'KIR', 'NOC'], name: 'Dzień św. Patryka', text: 'Parady, zielone piwo i muzyka w pubach — w Dublinie kilkudniowy festiwal.', crowds: true, when: fixed(3, 15, 3, 18) },
  { codes: ['VLC'], name: 'Fallas', text: 'Ogromne figury z papier-mâché, codzienne pokazy pirotechniczne (mascletà) i palenie figur 19 marca.', crowds: true, when: fixed(3, 15, 3, 19) },
  { codes: ['SVQ', 'AGP', 'ZAZ', 'MAD'], name: 'Semana Santa', text: 'Wielki Tydzień: nocne procesje bractw z ogromnymi platformami — najbardziej spektakularne w Sewilli i Maladze.', crowds: true, when: (y) => [addDays(easter(y), -7), easter(y)] },
  { codes: ['FCO', 'CIA'], name: 'Wielkanoc w Watykanie', text: 'Liturgie papieskie i błogosławieństwo Urbi et Orbi — w Rzymie wyjątkowo tłoczno.', crowds: true, when: (y) => [addDays(easter(y), -7), addDays(easter(y), 1)] },
  { codes: ['SVQ'], name: 'Feria de Abril', text: 'Tydzień flamenco, strojów andaluzyjskich i namiotów (casetas) dwa tygodnie po Wielkanocy.', crowds: true, when: (y) => [addDays(easter(y), 13), addDays(easter(y), 20)] },
  { codes: ['AMS', 'EIN'], name: 'Sezon tulipanów (Keukenhof)', text: 'Ogród Keukenhof otwarty tylko wiosną — pola tulipanów kwitną zwykle od kwietnia do początku maja.', when: fixed(3, 25, 5, 10) },
  { codes: ['AMS', 'EIN'], name: 'Dzień Króla', text: 'Całe miasto na pomarańczowo: pchli targ na ulicach, łodzie na kanałach i koncerty.', crowds: true, when: (y) => (dow(md(y, 4, 27)) === 0 ? [md(y, 4, 26), md(y, 4, 26)] : [md(y, 4, 27), md(y, 4, 27)]) },
  { codes: ['PRG'], name: 'Praska Wiosna', text: 'Międzynarodowy festiwal muzyki klasycznej, od 12 maja (rocznica śmierci Smetany).', when: fixed(5, 12, 6, 3) },
  { codes: ['LIS'], name: 'Festas de Lisboa (św. Antoni)', text: 'Uliczne zabawy z grillowanymi sardynkami w Alfamie, kulminacja w noc 12/13 czerwca.', crowds: true, when: fixed(6, 12, 6, 13) },
  { codes: ['OPO'], name: 'Noc św. Jana (São João)', text: 'Największa impreza Porto: plastikowe młoteczki, fajerwerki nad Douro i grillowane sardynki.', crowds: true, when: fixed(6, 23, 6, 24) },
  { codes: ['ALC'], name: 'Hogueras de San Juan', text: 'Ognie św. Jana: figury z papier-mâché palone w noc 24 czerwca, pokazy pirotechniczne.', crowds: true, when: fixed(6, 20, 6, 24) },
  { codes: ['ARN', 'GOT', 'VXO', 'HEL', 'OSL', 'TRF'], name: 'Noc świętojańska (Midsommar)', text: 'Najważniejsze letnie święto Skandynawii — tańce wokół słupa, wiele sklepów i atrakcji zamkniętych.', when: (y) => { let d = md(y, 6, 19); while (dow(d) !== 5) d = addDays(d, 1); return [d, addDays(d, 1)]; } },
  { codes: ['CDG', 'LYS', 'MRS', 'TLS', 'BIQ', 'FNI', 'PGF', 'BZR', 'CCF'], name: 'Fête de la Musique', text: 'Darmowe koncerty na ulicach całej Francji w najdłuższy dzień roku.', when: fixed(6, 21, 6, 21) },
  { codes: ['VRN'], name: 'Festiwal operowy w Arenie', text: 'Opery pod gołym niebem w rzymskim amfiteatrze — bilety warto kupić z wyprzedzeniem.', when: fixed(6, 13, 9, 7) },
  { codes: ['CDG', 'BVA'], name: 'Święto Narodowe (14 lipca)', text: 'Defilada na Polach Elizejskich i fajerwerki przy wieży Eiffla.', crowds: true, when: fixed(7, 14, 7, 14) },
  { codes: ['DBV'], name: 'Letni Festiwal w Dubrowniku', text: 'Teatr i muzyka klasyczna na placach i w fortach starego miasta.', when: fixed(7, 10, 8, 25) },
  { codes: ['GDN'], name: 'Jarmark św. Dominika', text: 'Jeden z największych jarmarków w Europie — kramy w całym Głównym Mieście przez trzy tygodnie.', crowds: true, when: fixed(7, 25, 8, 15) },
  { codes: ['EDI'], name: 'Edinburgh Festival Fringe', text: 'Największy festiwal teatralny świata — tysiące spektakli, ceny noclegów kilkukrotnie wyższe.', crowds: true, when: fixed(8, 1, 8, 25) },
  { codes: ['BUD'], name: 'Sziget', text: 'Jeden z największych festiwali muzycznych Europy na wyspie na Dunaju.', crowds: true, when: fixed(8, 10, 8, 16) },
  { codes: ['STN', 'LTN', 'LGW'], name: 'Notting Hill Carnival', text: 'Karaibski karnawał uliczny w ostatni weekend sierpnia — największy w Europie.', crowds: true, when: (y) => { let d = md(y, 8, 31); while (dow(d) !== 1) d = addDays(d, -1); return [addDays(d, -1), d]; } },
  { codes: ['VLC'], name: 'La Tomatina (Buñol)', text: 'Bitwa na pomidory w miasteczku pod Walencją, w ostatnią środę sierpnia (bilety obowiązkowe).', when: (y) => { let d = md(y, 8, 31); while (dow(d) !== 3) d = addDays(d, -1); return [d, d]; } },
  { codes: ['BCN', 'GRO', 'REU'], name: 'La Mercè', text: 'Święto patronki Barcelony: wieże ludzkie (castells), parady olbrzymów i correfoc.', crowds: true, when: fixed(9, 20, 9, 24) },
  {
    codes: ['MUC', 'FMM'],
    name: 'Oktoberfest',
    text: 'Największe święto piwa na świecie — namioty na Theresienwiese; hotele drożeją kilkukrotnie.',
    crowds: true,
    when: (y) => {
      let end = md(y, 10, 1);
      while (dow(end) !== 0) end = addDays(end, 1);
      if (end < md(y, 10, 3)) end = md(y, 10, 3);
      return [addDays(end, -16), end];
    },
  },
  { codes: ['POZ'], name: 'Imieniny ulicy Święty Marcin', text: 'Parada św. Marcina i rogale świętomarcińskie na każdym kroku (11 listopada).', when: fixed(11, 11, 11, 11) },
  { codes: ['LYS'], name: 'Fête des Lumières', text: 'Cztery noce świetlnych instalacji na budynkach całego miasta.', crowds: true, when: fixed(12, 5, 12, 8) },
];

/** Wydarzenia w mieście, które nachodzą na podany zakres dat. */
export function eventsFor(code: string, from: string, to: string): (CityEvent & { start: string; end: string })[] {
  const years = [...new Set([Number(from.slice(0, 4)) - 1, Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
  const out: (CityEvent & { start: string; end: string })[] = [];
  for (const e of EVENTS) {
    if (!e.codes.includes(code)) continue;
    for (const y of years) {
      const [s, t] = e.when(y);
      if (s <= to && t >= from && !out.some((x) => x.name === e.name)) out.push({ ...e, start: s, end: t });
    }
  }
  return out;
}

/** Najbliższe wydarzenia w mieście (do przewodników): najwyżej `n`, od dziś. */
export function upcomingEvents(code: string, today: string, n = 4) {
  return eventsFor(code, today, addDays(today, 366))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, n);
}
