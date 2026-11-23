/**
 * Mapa podróżnika: odwiedzone kraje zapisane w przeglądarce (localStorage) i dopasowanie konturów mapy
 * (kody liczbowe ISO 3166 z Natural Earth) do kodów dwuliterowych używanych w danych o lotach.
 */
import { useEffect, useState } from 'react';

const KEY = 'lh-visited';

/** ISO 3166-1 numeryczny → alfa-2 (małe litery) dla Europy, Afryki Północnej, Bliskiego Wschodu i Azji Środkowej. */
export const ISO_NUM: Record<string, string> = {
  '008': 'al', '020': 'ad', '040': 'at', '056': 'be', '070': 'ba', '100': 'bg', '112': 'by', '191': 'hr', '196': 'cy', '203': 'cz', '208': 'dk', '233': 'ee',
  '234': 'fo', '246': 'fi', '248': 'ax', '250': 'fr', '276': 'de', '300': 'gr', '304': 'gl', '348': 'hu', '352': 'is', '372': 'ie', '380': 'it', '428': 'lv',
  '438': 'li', '440': 'lt', '442': 'lu', '470': 'mt', '498': 'md', '499': 'me', '528': 'nl', '578': 'no', '616': 'pl', '620': 'pt', '642': 'ro', '643': 'ru',
  '674': 'sm', '688': 'rs', '703': 'sk', '705': 'si', '724': 'es', '752': 'se', '756': 'ch', '804': 'ua', '807': 'mk', '826': 'gb', '831': 'gg', '832': 'je',
  '833': 'im', '792': 'tr', '268': 'ge', '051': 'am', '031': 'az', '398': 'kz', '860': 'uz', '417': 'kg', '762': 'tj', '795': 'tm', '012': 'dz', '504': 'ma',
  '732': 'eh', '788': 'tn', '434': 'ly', '818': 'eg', '376': 'il', '275': 'ps', '400': 'jo', '422': 'lb', '760': 'sy', '368': 'iq', '364': 'ir', '682': 'sa',
  '784': 'ae', '634': 'qa', '414': 'kw', '512': 'om', '887': 'ye', '004': 'af', '586': 'pk', '356': 'in', '729': 'sd', '478': 'mr', '466': 'ml', '562': 'ne',
  '148': 'td', '124': 'ca', '156': 'cn', '496': 'mn', '764': 'th', '704': 'vn', '144': 'lk', '524': 'np', '231': 'et', '404': 'ke', '834': 'tz', '710': 'za',
};
/** Kontury bez kodu liczbowego. */
export const ISO_NAME: Record<string, string> = { Kosovo: 'xk', 'N. Cyprus': 'cy' };

/** Kraje europejskie (do statystyki „X z 46 krajów Europy”). */
export const EUROPE = new Set([
  'al', 'ad', 'at', 'by', 'be', 'ba', 'bg', 'hr', 'cy', 'cz', 'dk', 'ee', 'fi', 'fr', 'de', 'gr', 'hu', 'is', 'ie', 'it', 'xk', 'lv', 'li', 'lt', 'lu', 'mt',
  'md', 'mc', 'me', 'nl', 'mk', 'no', 'pl', 'pt', 'ro', 'ru', 'sm', 'rs', 'sk', 'si', 'es', 'se', 'ch', 'ua', 'gb', 'va',
]);

export function getVisited(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setVisited(list: string[]) {
  localStorage.setItem(KEY, JSON.stringify([...new Set(list)].sort()));
  dispatchEvent(new Event('lh-visited'));
}

export function useVisited(): [string[], (cc: string) => void, (list: string[]) => void] {
  const [v, setV] = useState(getVisited);
  useEffect(() => {
    const on = () => setV(getVisited());
    addEventListener('lh-visited', on);
    addEventListener('storage', on);
    return () => {
      removeEventListener('lh-visited', on);
      removeEventListener('storage', on);
    };
  }, []);
  const toggle = (cc: string) => setVisited(v.includes(cc) ? v.filter((x) => x !== cc) : [...v, cc]);
  return [v, toggle, setVisited];
}
