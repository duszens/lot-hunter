/**
 * Praktyczne informacje o krajach docelowych dla obywateli Polski: dokumenty, wtyczki, roaming, EKUZ,
 * numery alarmowe, ruch drogowy. Stan wiedzy: listopad 2026; przepisy się zmieniają, więc przy każdym kraju
 * jest link do strony MSZ „Informacje dla podróżujących” (gov.pl/web/dyplomacja/<kraj>, adresy sprawdzone 2026-11-20).
 *
 * Do tego szacunek emisji CO₂ lotu.
 */

export type DocKind = 'id' | 'passport';

export interface CountryInfo {
  /** Wystarczy dowód osobisty czy potrzebny paszport. */
  doc: DocKind;
  /** Dodatkowe wymagania (wiza, zezwolenie elektroniczne). */
  docNote?: string;
  /** Unia Europejska / EOG: roaming jak w kraju. */
  roaming: boolean;
  /** Karta EKUZ działa (UE, EOG, Szwajcaria, Wielka Brytania). */
  ehic: boolean;
  /** Typy gniazdek; adapter = polska wtyczka (E/F) nie pasuje bez przejściówki. */
  plugs: string;
  adapter: boolean;
  /** Ruch lewostronny. */
  left?: boolean;
  /** Numery alarmowe, gdy 112 nie wystarcza albo nie działa wszędzie. */
  emergency?: string;
  /** Adres na gov.pl/web/dyplomacja/<slug>. */
  msz: string;
}

const EU = (msz: string, plugs = 'C, F', extra: Partial<CountryInfo> = {}): CountryInfo => ({
  doc: 'id',
  roaming: true,
  ehic: true,
  plugs,
  adapter: false,
  msz,
  ...extra,
});

export const COUNTRY_INFO: Record<string, CountryInfo> = {
  at: EU('austria'),
  be: EU('belgia', 'C, E'),
  bg: EU('bulgaria'),
  hr: EU('chorwacja'),
  cy: EU('cypr', 'G', { adapter: true, left: true }),
  cz: EU('czechy', 'C, E'),
  dk: EU('dania', 'C, E, F, K'),
  ee: EU('estonia'),
  fi: EU('finlandia'),
  fr: EU('francja', 'C, E'),
  gr: EU('grecja'),
  es: EU('hiszpania'),
  nl: EU('holandia'),
  ie: EU('irlandia', 'G', { adapter: true, left: true }),
  is: EU('islandia'),
  lt: EU('litwa'),
  lu: EU('luksemburg'),
  lv: EU('lotwa'),
  mt: EU('malta', 'G', { adapter: true, left: true }),
  de: EU('niemcy'),
  no: EU('norwegia'),
  pl: EU('polska', 'C, E'),
  pt: EU('portugalia'),
  ro: EU('rumunia'),
  sk: EU('slowacja', 'C, E'),
  si: EU('slowenia'),
  se: EU('szwecja'),
  hu: EU('wegry'),
  it: EU('wlochy', 'C, F, L', { adapter: false }),
  ch: { doc: 'id', roaming: false, ehic: true, plugs: 'C, J', adapter: true, msz: 'szwajcaria' },
  gb: {
    doc: 'passport',
    docNote: 'elektroniczne zezwolenie ETA (składa się online przed wyjazdem)',
    roaming: false,
    ehic: true,
    plugs: 'G',
    adapter: true,
    left: true,
    emergency: '999 lub 112',
    msz: 'wielka-brytania',
  },
  al: { doc: 'id', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'albania' },
  ba: { doc: 'id', roaming: false, ehic: false, plugs: 'C, F', adapter: false, emergency: '122 policja, 124 pogotowie', msz: 'bosnia-i-hercegowina' },
  me: { doc: 'id', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'czarnogora' },
  md: { doc: 'id', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'moldawia' },
  ge: { doc: 'id', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'gruzja' },
  tr: { doc: 'passport', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'turcja' },
  ma: {
    doc: 'passport',
    roaming: false,
    ehic: false,
    plugs: 'C, E',
    adapter: false,
    emergency: '19 policja, 15 pogotowie',
    msz: 'maroko',
  },
  eg: {
    doc: 'passport',
    docNote: 'wiza (na lotnisku albo wcześniej e-wiza); paszport ważny co najmniej 6 miesięcy',
    roaming: false,
    ehic: false,
    plugs: 'C, F',
    adapter: false,
    emergency: '122 policja, 123 pogotowie',
    msz: 'egipt',
  },
  il: {
    doc: 'passport',
    docNote: 'elektroniczne zezwolenie ETA-IL przed wyjazdem',
    roaming: false,
    ehic: false,
    plugs: 'C, H',
    adapter: false,
    emergency: '100 policja, 101 pogotowie',
    msz: 'izrael',
  },
  ae: {
    doc: 'passport',
    docNote: 'paszport ważny co najmniej 6 miesięcy',
    roaming: false,
    ehic: false,
    plugs: 'G',
    adapter: true,
    emergency: '999 policja, 998 pogotowie',
    msz: 'zjednoczone-emiraty-arabskie',
  },
  kz: { doc: 'passport', roaming: false, ehic: false, plugs: 'C, F', adapter: false, msz: 'kazachstan' },
  kr: {
    doc: 'passport',
    docNote: 'sprawdź, czy potrzebne jest elektroniczne zezwolenie K-ETA',
    roaming: false,
    ehic: false,
    plugs: 'C, F',
    adapter: false,
    emergency: '112 policja, 119 pogotowie',
    msz: 'korea-poludniowa',
  },
};

export const mszUrl = (cc: string) =>
  COUNTRY_INFO[cc] ? `https://www.gov.pl/web/dyplomacja/${COUNTRY_INFO[cc].msz}` : 'https://www.gov.pl/web/dyplomacja/informacje-dla-podrozujacych';

/**
 * Emisja CO₂ na pasażera w jedną stronę (kg). Odległość po kole wielkim + 8% (objazdy, podejście),
 * ok. 90 g CO₂ na pasażerokilometr dla krótkich i średnich lotów w klasie ekonomicznej (rząd wielkości
 * z kalkulatorów ICAO i DEFRA; tanie linie z gęstym układem foteli są bliżej 70 g, rejsy z przesiadką wyżej).
 * Bez efektów nie-CO₂ na dużej wysokości, które według części metod podwajają wpływ na klimat.
 */
export const flightCo2Kg = (km: number) => Math.round(km * 1.08 * 0.09);

/** Ile kilometrów autem z silnikiem benzynowym daje tę samą emisję (ok. 0,17 kg CO₂/km). */
export const carKmEquivalent = (kg: number) => Math.round(kg / 0.17 / 10) * 10;
