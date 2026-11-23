/**
 * Odszkodowanie za opóźniony, odwołany lot i odmowę wejścia na pokład — rozporządzenie (WE) nr 261/2004
 * z orzecznictwem TSUE (Sturgeon: opóźnienie ≥ 3 h w miejscu docelowym = jak odwołanie; Folkerts: przy przesiadce
 * na jednej rezerwacji liczy się opóźnienie w miejscu docelowym i odległość do niego). Po Brexicie odloty z Wielkiej
 * Brytanii obejmuje brytyjskie UK261 (te same zasady, kwoty w funtach).
 *
 * To kalkulator orientacyjny: o wypłacie decyduje przewoźnik (a w sporze — sąd albo ULC).
 */
import { kmBetween } from './airport-transfers.ts';

/** Kraje, w których obowiązuje 261/2004: UE, EOG (Islandia, Norwegia, Liechtenstein) i Szwajcaria. */
export const EU261_COUNTRIES = new Set([
  'at', 'be', 'bg', 'hr', 'cy', 'cz', 'dk', 'ee', 'fi', 'fr', 'de', 'gr', 'hu', 'ie', 'it', 'lv', 'lt', 'lu', 'mt', 'nl', 'pl', 'pt', 'ro', 'sk', 'si',
  'es', 'se', 'is', 'no', 'li', 'ch',
]);

/** Przewoźnicy z licencją w UE/EOG/Szwajcarii (nazwy jak w danych) — liczą się przy lotach do UE spoza niej. */
export const EU_CARRIERS = [
  'Ryanair', 'Wizz Air', 'Wizz Air Malta', 'LOT', 'easyJet', 'Lufthansa', 'Eurowings', 'KLM', 'Air France', 'Austrian', 'Swiss', 'SAS', 'Norwegian',
  'Air Dolomiti', 'Brussels Airlines', 'Vueling', 'Aegean', 'Enter Air', 'Smartwings', 'airBaltic', 'Finnair', 'TAP', 'ITA Airways', 'Iberia', 'Lauda', 'Buzz', 'Malta Air',
];

export type Problem = 'delay' | 'cancel' | 'denied';
export type Cause = 'airline' | 'extraordinary' | 'unknown';
/** Z jakim wyprzedzeniem przewoźnik powiadomił o odwołaniu lotu. */
export type Notice = '14+' | '7-13' | '<7';

export interface ClaimInput {
  problem: Problem;
  /** Odległość po ortodromie (km) między lotniskiem wylotu a miejscem docelowym. */
  km: number;
  /** Kraj wylotu i kraj docelowy (kody małymi literami). */
  from: string;
  to: string;
  /** Przewoźnik wykonujący lot ma licencję w UE/EOG/CH. */
  euCarrier: boolean;
  /** O ile minut później niż w rozkładzie dotarłeś do celu (przy odwołaniu — lotem zastępczym; brak lotu = Infinity). */
  arrivalDelayMin: number;
  cause: Cause;
  /** Tylko odwołanie: wyprzedzenie powiadomienia. */
  notice?: Notice;
  /** Tylko odwołanie: o ile minut wcześniej niż planowo wyleciał lot zastępczy (0 = nie wcześniej). */
  rerouteEarlierMin?: number;
}

export interface ClaimResult {
  /** Czy lot w ogóle podlega przepisom. */
  covered: boolean;
  /** Przepisy: unijne albo brytyjskie. */
  law: 'EU261' | 'UK261' | null;
  /** Kwota na osobę (0 = nie należy się). */
  amount: number;
  currency: 'EUR' | 'GBP';
  /** Pełna kwota dla tej odległości (bez obniżki). */
  full: number;
  /** Kwota obniżona o 50% (art. 7 ust. 2). */
  halved: boolean;
  /** Przedział odległości: 0 = do 1500 km, 1 = 1500–3500 km (albo > 1500 km w UE), 2 = ponad 3500 km. */
  band: 0 | 1 | 2;
  /** Wyjaśnienie krok po kroku. */
  reasons: string[];
  /** Prawo do opieki (posiłki, nocleg) i inne uprawnienia niezależne od odszkodowania. */
  care: string[];
}

const EUR = [250, 400, 600];
const GBP = [220, 350, 520];
/** Opóźnienie (min), od którego przysługuje opieka (posiłki), wg przedziału odległości. */
const CARE_MIN = [120, 180, 240];
/** Lot zastępczy: obniżka 50%, gdy dotarł z opóźnieniem nie większym niż (min), wg przedziału. */
const HALF_MIN = [120, 180, 240];

const hours = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

/** Odległość lotniska do lotniska (km, zaokrąglona) — do kalkulatora i stron SEO. */
export const flightKm = (a: { lat: number | null; lon: number | null }, b: { lat: number | null; lon: number | null }) =>
  a.lat == null || a.lon == null || b.lat == null || b.lon == null ? null : Math.round(kmBetween(a.lat, a.lon, b.lat, b.lon));

/** Przedział odległości z uwzględnieniem lotów wewnątrz UE (ponad 1500 km w UE zawsze środkowy). */
export function distanceBand(km: number, from: string, to: string): 0 | 1 | 2 {
  if (km <= 1500) return 0;
  if (EU261_COUNTRIES.has(from) && EU261_COUNTRIES.has(to)) return 1;
  return km <= 3500 ? 1 : 2;
}

/** Kwoty za lot na trasie (do tabel na stronach): [EUR, przedział]. */
export function routeAmount(km: number, from: string, to: string) {
  const band = distanceBand(km, from, to);
  return { band, eur: EUR[band] };
}

export function compensation(i: ClaimInput): ClaimResult {
  const reasons: string[] = [];
  const care: string[] = [];
  const uk = i.from === 'gb';
  const fromEU = EU261_COUNTRIES.has(i.from);
  const toEU = EU261_COUNTRIES.has(i.to);
  const covered = fromEU || uk || (toEU && i.euCarrier);
  const law: ClaimResult['law'] = !covered ? null : uk && !(toEU && i.euCarrier) ? 'UK261' : 'EU261';
  const currency = law === 'UK261' ? 'GBP' : 'EUR';
  const band = distanceBand(i.km, i.from, i.to);
  const full = (currency === 'GBP' ? GBP : EUR)[band];
  const out = (amount: number, halved = false): ClaimResult => ({ covered, law, amount, currency, full, halved, band, reasons, care });

  if (!covered) {
    reasons.push(
      'Lot spoza UE do UE przewoźnikiem spoza UE nie podlega rozporządzeniu 261/2004 — sprawdź przepisy kraju wylotu (np. Turcja i Izrael mają własne zasady) i regulamin przewoźnika.',
    );
    return out(0);
  }
  if (fromEU) reasons.push('Lot z kraju UE (albo Norwegii, Islandii, Szwajcarii) — przepisy obowiązują bez względu na przewoźnika.');
  else if (law === 'UK261') reasons.push('Lot z Wielkiej Brytanii — obowiązują brytyjskie przepisy UK261 (te same zasady, kwoty w funtach).');
  else reasons.push('Lot do UE przewoźnikiem z licencją unijną — przepisy obowiązują.');

  const bandText =
    band === 0
      ? `trasa do 1500 km (${i.km.toLocaleString('pl-PL')} km)`
      : band === 1
        ? i.km > 3500
          ? `lot w obrębie UE dłuższy niż 1500 km (${i.km.toLocaleString('pl-PL')} km) — stawka środkowa`
          : `trasa 1500–3500 km (${i.km.toLocaleString('pl-PL')} km)`
        : `trasa ponad 3500 km poza UE (${i.km.toLocaleString('pl-PL')} km)`;
  reasons.push(`Odległość: ${bandText}, pełna kwota ${full} ${currency === 'GBP' ? '£' : '€'}.`);

  // opieka — niezależnie od przyczyny
  const careMin = CARE_MIN[band];
  if (i.problem === 'delay' && i.arrivalDelayMin >= careMin) {
    care.push(`Przy opóźnieniu wylotu od ${hours(careMin)} przewoźnik musi zapewnić posiłki i napoje, a gdy lot przesunie się na następny dzień — hotel i dojazd do niego.`);
  } else if (i.problem !== 'delay') {
    care.push('Przy odwołaniu i odmowie wejścia przysługuje wybór: zwrot pieniędzy za bilet albo lot zastępczy, a w czasie czekania posiłki i w razie potrzeby hotel.');
  }
  if (i.problem === 'delay' && i.arrivalDelayMin >= 300) care.push('Przy opóźnieniu od 5 godzin możesz zrezygnować z lotu i dostać zwrot pieniędzy za bilet.');
  care.push('Wydatki, których przewoźnik nie pokrył (jedzenie, hotel, taksówka), zachowaj na paragonach — możesz domagać się ich zwrotu osobno.');

  if (i.cause === 'extraordinary' && i.problem !== 'denied') {
    reasons.push(
      'Nadzwyczajne okoliczności (pogoda, strajk kontroli ruchu lotniczego, zamknięcie lotniska, zagrożenie bezpieczeństwa, zderzenie z ptakiem) zwalniają z odszkodowania — ale przewoźnik musi to udowodnić. Usterki techniczne i strajk własnych pracowników linii nadzwyczajne nie są.',
    );
    return out(0);
  }
  if (i.cause === 'unknown') reasons.push('Przyczyna nieznana: to przewoźnik musi wykazać nadzwyczajne okoliczności — do tego czasu odszkodowanie się należy.');

  if (i.problem === 'delay') {
    if (i.arrivalDelayMin < 180) {
      reasons.push(`Do celu dotarłeś ${hours(Math.max(0, i.arrivalDelayMin))} po czasie — odszkodowanie przysługuje od 3 godzin opóźnienia w miejscu docelowym (liczy się otwarcie drzwi samolotu).`);
      return out(0);
    }
    if (band === 2 && i.arrivalDelayMin < 240) {
      reasons.push('Trasa ponad 3500 km i opóźnienie 3–4 h — kwota obniżona o połowę.');
      return out(full / 2, true);
    }
    reasons.push(`Opóźnienie w miejscu docelowym ${hours(i.arrivalDelayMin)} — od 3 godzin należy się pełna kwota.`);
    return out(full);
  }

  if (i.problem === 'cancel') {
    const notice = i.notice ?? '<7';
    const earlier = i.rerouteEarlierMin ?? 0;
    if (notice === '14+') {
      reasons.push('Powiadomienie o odwołaniu co najmniej 14 dni przed wylotem — odszkodowanie się nie należy (zostaje zwrot pieniędzy albo lot zastępczy).');
      return out(0);
    }
    if (notice === '7-13' && earlier <= 120 && i.arrivalDelayMin <= 240) {
      reasons.push('Powiadomienie 7–13 dni wcześniej i lot zastępczy wylatujący najwyżej 2 h wcześniej oraz docierający najwyżej 4 h później — odszkodowanie się nie należy.');
      return out(0);
    }
    if (notice === '<7' && earlier <= 60 && i.arrivalDelayMin <= 120) {
      reasons.push('Powiadomienie krócej niż 7 dni wcześniej, ale lot zastępczy wyleciał najwyżej 1 h wcześniej i dotarł najwyżej 2 h później — odszkodowanie się nie należy.');
      return out(0);
    }
    reasons.push(notice === '<7' ? 'Odwołanie zgłoszone krócej niż 7 dni przed wylotem.' : 'Odwołanie zgłoszone 7–13 dni przed wylotem, a lot zastępczy był za mało dogodny.');
  } else {
    reasons.push('Odmowa wejścia na pokład wbrew Twojej woli (np. nadkomplet pasażerów) — odszkodowanie należy się od razu, bez względu na przyczynę.');
  }
  if (Number.isFinite(i.arrivalDelayMin) && i.arrivalDelayMin <= HALF_MIN[band]) {
    reasons.push(`Lot zastępczy dotarł najwyżej ${hours(HALF_MIN[band])} po planowanym czasie — przewoźnik może obniżyć kwotę o połowę.`);
    return out(full / 2, true);
  }
  return out(full);
}

/** Treść wniosku do przewoźnika (po polsku albo angielsku) — do skopiowania do formularza lub e-maila. */
export function claimLetter(
  lang: 'pl' | 'en',
  f: { name: string; booking: string; flight: string; date: string; route: string; problem: Problem; delayMin: number; amount: number; currency: string; iban: string },
) {
  const sym = f.currency === 'GBP' ? 'GBP' : 'EUR';
  const delay = f.problem === 'delay' ? hours(f.delayMin) : '';
  if (lang === 'en') {
    const what =
      f.problem === 'delay'
        ? `arrived at the final destination ${delay} late`
        : f.problem === 'cancel'
          ? 'was cancelled'
          : 'was overbooked and I was denied boarding against my will';
    return `Subject: Compensation claim under Regulation (EC) No 261/2004 — booking ${f.booking || '[booking ref]'}

Dear Sir or Madam,

I was a passenger on flight ${f.flight || '[flight no.]'} on ${f.date || '[date]'} (${f.route || '[route]'}), booking reference ${f.booking || '[booking ref]'}. The flight ${what}.

Under Articles 5, 7 and 4 of Regulation (EC) No 261/2004, as interpreted by the Court of Justice of the EU (C-402/07 Sturgeon, C-581/10 Nelson), I am entitled to compensation of ${f.amount} ${sym} per passenger. I am not aware of any extraordinary circumstances; if you rely on them, please provide evidence.

Please pay the compensation within 14 days to:
${f.name || '[full name]'}
IBAN: ${f.iban || '[IBAN]'}

I also request reimbursement of the attached receipts for meals and other expenses, if any.

Yours faithfully,
${f.name || '[full name]'}`;
  }
  const what =
    f.problem === 'delay'
      ? `dotarł do miejsca docelowego z opóźnieniem ${delay}`
      : f.problem === 'cancel'
        ? 'został odwołany'
        : 'miał nadkomplet pasażerów i odmówiono mi wejścia na pokład wbrew mojej woli';
  return `Temat: Wniosek o odszkodowanie na podstawie rozporządzenia (WE) nr 261/2004 — rezerwacja ${f.booking || '[numer rezerwacji]'}

Szanowni Państwo,

byłem/byłam pasażerem lotu ${f.flight || '[numer lotu]'} w dniu ${f.date || '[data]'} (${f.route || '[trasa]'}), numer rezerwacji ${f.booking || '[numer rezerwacji]'}. Lot ${what}.

Na podstawie art. 5, 7 i 4 rozporządzenia (WE) nr 261/2004, w wykładni Trybunału Sprawiedliwości UE (sprawy C-402/07 Sturgeon, C-581/10 Nelson), przysługuje mi odszkodowanie w wysokości ${f.amount} ${sym} na pasażera. Nic mi nie wiadomo o nadzwyczajnych okolicznościach; jeśli Państwo się na nie powołują, proszę o przedstawienie dowodów.

Proszę o wypłatę odszkodowania w ciągu 14 dni na rachunek:
${f.name || '[imię i nazwisko]'}
IBAN: ${f.iban || '[numer rachunku]'}

Proszę także o zwrot udokumentowanych wydatków na posiłki i inne koszty (paragony w załączeniu), jeśli dotyczy.

Z poważaniem
${f.name || '[imię i nazwisko]'}`;
}
