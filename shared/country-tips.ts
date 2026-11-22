/**
 * Praktyczne informacje o kraju (uzupełnienie shared/travel-info.ts): napiwki, woda z kranu, płatność kartą
 * i gotówką, roaming poza UE. Ogólne zwyczaje, stan wiedzy: listopad 2026 — przed wyjazdem warto sprawdzić
 * aktualne zasady u operatora komórkowego i w banku.
 */
import { COUNTRY_INFO } from './travel-info.ts';

/** yes = można pić; mostly = bezpieczna, ale smak lub stan rur bywa różny (wielu pije butelkowaną); no = butelkowana. */
export type Water = 'yes' | 'mostly' | 'no';
/** card = karta prawie wszędzie; mixed = karta w większości miejsc, gotówka się przydaje; cash = gotówka często konieczna. */
export type Pay = 'card' | 'mixed' | 'cash';

export interface CountryTips {
  tip: string;
  water: Water;
  pay: Pay;
  /** Dodatkowa uwaga o płatnościach lub zwyczajach. */
  note?: string;
}

const T = (tip: string, water: Water, pay: Pay, note?: string): CountryTips => ({ tip, water, pay, ...(note ? { note } : {}) });
const ROUND = 'zaokrąglenie rachunku albo 5–10% w restauracji, gdy obsługa była dobra';
const TEN = 'ok. 10% w restauracji';
const NONE = 'napiwki nie są oczekiwane — najwyżej zaokrąglenie';

export const COUNTRY_TIPS: Record<string, CountryTips> = {
  at: T('ok. 5–10%: przy płaceniu podaje się od razu kwotę z napiwkiem', 'yes', 'mixed', 'W części kawiarni i restauracji tylko gotówka.'),
  be: T(ROUND, 'yes', 'card'),
  bg: T(TEN, 'mostly', 'mixed'),
  hr: T(TEN, 'yes', 'mixed'),
  cy: T('5–10%, jeśli nie doliczono opłaty serwisowej', 'mostly', 'card'),
  cz: T(TEN, 'yes', 'card'),
  dk: T(NONE, 'yes', 'card', 'Prawie wszystko zapłacisz kartą lub telefonem.'),
  ee: T(NONE, 'yes', 'card'),
  fi: T(NONE, 'yes', 'card', 'Prawie wszystko zapłacisz kartą lub telefonem.'),
  fr: T('obsługa jest wliczona w cenę (service compris) — zostawia się drobne', 'yes', 'card'),
  gr: T('5–10% w restauracji', 'mostly', 'mixed', 'Na wyspach woda z kranu często jest odsalana — lepiej butelkowana.'),
  es: T(ROUND, 'mostly', 'card', 'Woda z kranu jest bezpieczna, ale na wyspach i wybrzeżu ma wyraźny smak — wielu kupuje butelkowaną.'),
  nl: T(ROUND, 'yes', 'card', 'W części sklepów i barów działają tylko karty debetowe; gotówki potrzeba niewiele.'),
  ie: T('10–15% w restauracji, jeśli nie doliczono; w pubie przy barze nie trzeba', 'yes', 'card'),
  is: T(NONE, 'yes', 'card', 'Prawie wszystko zapłacisz kartą — gotówka praktycznie niepotrzebna.'),
  lt: T(TEN, 'yes', 'card'),
  lu: T(ROUND, 'yes', 'card'),
  lv: T(TEN, 'yes', 'card'),
  mt: T('5–10% w restauracji', 'mostly', 'card', 'Woda z kranu jest odsalana i bezpieczna, ale większość pije butelkowaną.'),
  de: T('ok. 5–10%: przy płaceniu podaje się od razu kwotę z napiwkiem', 'yes', 'mixed', 'Gotówka wciąż popularna — w części restauracji i piekarni nie zapłacisz kartą.'),
  no: T(NONE, 'yes', 'card', 'Prawie wszystko zapłacisz kartą lub telefonem.'),
  pl: T(TEN, 'yes', 'card'),
  pt: T('5–10% w restauracji, w kawiarni drobne', 'yes', 'card', 'Opłaty drogowe na autostradach: przy wynajmie auta zapytaj o elektroniczne urządzenie.'),
  ro: T(TEN, 'mostly', 'mixed'),
  sk: T(TEN, 'yes', 'card'),
  si: T(ROUND, 'yes', 'card'),
  se: T(NONE, 'yes', 'card', 'Wiele miejsc w ogóle nie przyjmuje gotówki.'),
  hu: T('10–15%, jeśli opłata serwisowa nie jest doliczona do rachunku', 'yes', 'card'),
  it: T('napiwek nie jest obowiązkowy; na rachunku bywa opłata za nakrycie (coperto)', 'yes', 'card', 'Kawa przy barze jest tańsza niż przy stoliku.'),
  ch: T('obsługa jest wliczona — zaokrąglenie mile widziane', 'yes', 'card', 'Waluta to frank; euro bywa przyjmowane po słabym kursie.'),
  gb: T('10–12,5% w restauracji (często już doliczone jako service charge); w pubie przy barze nie', 'yes', 'card', 'W Londynie metro i autobusy: zbliżeniowo kartą, bez kupowania biletu.'),
  al: T(TEN, 'no', 'cash', 'Poza większymi hotelami i sklepami płaci się gotówką (lek; euro często przyjmowane).'),
  ba: T(TEN, 'mostly', 'cash', 'Gotówka (marka zamienna, KM) przydaje się w mniejszych lokalach i taksówkach.'),
  me: T(TEN, 'mostly', 'mixed', 'Walutą jest euro.'),
  md: T(TEN, 'no', 'cash', 'W Kiszyniowie karta działa w wielu miejscach, poza stolicą potrzebna gotówka (lej).'),
  ge: T('na rachunku często jest 10% opłaty serwisowej — wtedy napiwek niepotrzebny', 'mostly', 'mixed', 'W miastach karta działa prawie wszędzie, w górach i na targach gotówka (lari).'),
  tr: T('5–10% w restauracji', 'no', 'mixed', 'Na bazarze się targuje; w taksówce warto mieć gotówkę (liry).'),
  ma: T('ok. 10% w restauracji; drobne dla przewodników, parkingowych i tragarzy', 'no', 'cash', 'W medynie płaci się gotówką (dirham) i się targuje; wymiana walut tylko w Maroku (dirhama nie wywieziesz).'),
  eg: T('bakszysz jest powszechny: drobne za każdą usługę, 10–15% w restauracji', 'no', 'cash', 'Wiza na lotnisku płatna w dolarach lub euro gotówką; miej drobne.'),
  il: T('10–15% w restauracji', 'yes', 'card', 'W szabat (od piątku wieczorem do soboty wieczorem) wiele sklepów i komunikacja nie działa.'),
  ae: T('10–15%, jeśli nie doliczono opłaty serwisowej', 'mostly', 'card', 'Woda z kranu jest odsalana i bezpieczna, ale prawie wszyscy piją butelkowaną.'),
  kz: T(TEN, 'no', 'mixed'),
  kr: T('napiwków się nie daje', 'yes', 'card', 'Karta działa prawie wszędzie, także w taksówkach.'),
};

export interface PracticalLine {
  kind: 'tip' | 'water' | 'pay' | 'roaming' | 'note';
  text: string;
}

const WATER: Record<Water, string> = {
  yes: 'Woda z kranu nadaje się do picia.',
  mostly: 'Woda z kranu jest zwykle bezpieczna, ale wielu pije butelkowaną.',
  no: 'Pij wodę butelkowaną (także do mycia zębów, jeśli masz wrażliwy żołądek).',
};
const PAY: Record<Pay, string> = {
  card: 'Kartą zapłacisz prawie wszędzie.',
  mixed: 'Kartą zapłacisz w większości miejsc, ale miej trochę gotówki.',
  cash: 'Gotówka często konieczna — wypłać ją z bankomatu na miejscu.',
};

/** Linie do pokazania w szczegółach okazji i w przewodniku. */
export function practicalLines(cc: string): PracticalLine[] {
  const t = COUNTRY_TIPS[cc];
  const info = COUNTRY_INFO[cc];
  const out: PracticalLine[] = [];
  if (t) {
    out.push({ kind: 'tip', text: `Napiwki: ${t.tip}.` });
    out.push({ kind: 'water', text: WATER[t.water] });
    out.push({ kind: 'pay', text: `${PAY[t.pay]} Przy płatności kartą wybieraj walutę lokalną, nie złotówki — przeliczenie terminala jest zwykle droższe.` });
  }
  if (info && !info.roaming) {
    out.push({
      kind: 'roaming',
      text:
        cc === 'gb'
          ? 'Roaming: część polskich operatorów traktuje Wielką Brytanię jak UE, część liczy osobno — sprawdź przed wyjazdem.'
          : cc === 'ch'
            ? 'Roaming: Szwajcaria nie należy do UE — dane bywają bardzo drogie; wykup pakiet u operatora albo kartę eSIM.'
            : 'Roaming: poza UE dane są drogie — wykup pakiet u operatora albo kartę eSIM lub lokalną kartę SIM na miejscu.',
    });
  }
  if (t?.note) out.push({ kind: 'note', text: t.note });
  return out;
}
