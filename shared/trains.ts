/**
 * Pociąg jako alternatywa dla lotu: najszybsze połączenia z Krakowa i Katowic (orientacyjnie, sprawdzone XI 2026).
 * Czas przejazdu najlepszych pociągów i cena biletu kupionego z wyprzedzeniem („od”) — w praktyce bywa drożej.
 * Przed podróżą sprawdź rozkład (link do wyszukiwarki połączeń komunikacją publiczną w Google Maps).
 */

export interface TrainOption {
  /** Stacja docelowa (do wyszukiwarki tras). */
  station: string;
  /** Z Krakowa / z Katowic: [minuty, cena od (zł)], null = brak sensownego połączenia. */
  krk: [number, number] | null;
  ktw: [number, number] | null;
  /** Uwaga, np. „pociąg nocny”, „z przesiadką”. */
  note?: string;
}

export const TRAINS: Record<string, TrainOption> = {
  WAW: { station: 'Warszawa Centralna', krk: [140, 60], ktw: [150, 60] },
  WMI: { station: 'Warszawa Centralna', krk: [140, 60], ktw: [150, 60] },
  GDN: { station: 'Gdańsk Główny', krk: [340, 80], ktw: [350, 80] },
  POZ: { station: 'Poznań Główny', krk: [330, 70], ktw: [300, 70], note: 'zwykle przez Wrocław' },
  LCJ: { station: 'Łódź Fabryczna', krk: [170, 50], ktw: [180, 50] },
  LUZ: { station: 'Lublin Główny', krk: [240, 60], ktw: [310, 60] },
  BZG: { station: 'Bydgoszcz Główna', krk: [360, 80], ktw: [370, 80] },
  SZZ: { station: 'Szczecin Główny', krk: [480, 90], ktw: [450, 90] },
  VIE: { station: 'Wien Hauptbahnhof', krk: [320, 100], ktw: [260, 100] },
  BTS: { station: 'Bratislava hlavná stanica', krk: [360, 100], ktw: [300, 90], note: 'zwykle z przesiadką' },
  PRG: { station: 'Praha hlavní nádraží', krk: [420, 100], ktw: [300, 90] },
  BRQ: { station: 'Brno hlavní nádraží', krk: [300, 80], ktw: [220, 70], note: 'zwykle z przesiadką' },
  PED: { station: 'Pardubice hlavní nádraží', krk: [330, 80], ktw: [240, 70] },
  BUD: { station: 'Budapest Keleti', krk: [600, 150], ktw: [540, 140], note: 'najwygodniej pociągiem nocnym' },
  BER: { station: 'Berlin Hauptbahnhof', krk: [425, 120], ktw: [360, 120] },
  LNZ: { station: 'Linz Hauptbahnhof', krk: [420, 140], ktw: [370, 130], note: 'z przesiadką w Wiedniu' },
};

export const trainFor = (code: string) => TRAINS[code] ?? null;

export const trainLink = (from: 'krk' | 'ktw', station: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from === 'krk' ? 'Kraków Główny' : 'Katowice dworzec')}&destination=${encodeURIComponent(station)}&travelmode=transit`;

export const durationLabel = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
