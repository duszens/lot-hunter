/**
 * Poziom cen w krajach docelowych względem Polski (Polska = 1).
 * Źródło: Eurostat prc_ppp_ind (konsumpcja indywidualna, A01) — Europa;
 * dla pozostałych krajów Bank Światowy: parytet siły nabywczej konsumpcji prywatnej / kurs rynkowy.
 * Wynik: shared/price-levels.ts. Dane roczne — uruchamiać raz do roku albo przy nowym kraju:
 * `node scripts/build-price-levels.mjs [adres albo plik danych strony]`
 */
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../shared/price-levels.ts', import.meta.url);
const SRC = process.argv[2] ?? 'https://lot-hunter.xyz/data/lot-hunter.json';
const ua = { headers: { 'user-agent': 'Mozilla/5.0 (lot-hunter price levels)' } };
const data = /^https?:/.test(SRC) ? await (await fetch(SRC, ua)).json() : JSON.parse(readFileSync(SRC, 'utf8'));
const countries = [...new Set([...data.meta.countries.map((c) => c.code), 'pl'])];

// Eurostat: kody krajów jak ISO, poza Grecją (EL) i Wielką Brytanią (UK)
const esCode = (cc) => ({ gr: 'EL', gb: 'UK' })[cc] ?? cc.toUpperCase();
const es = await (
  await fetch(
    'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_ppp_ind?na_item=PLI_EU27_2020&ppp_cat=A01&lastTimePeriod=1&format=JSON&lang=en',
    ua,
  )
).json();
const esYear = Object.keys(es.dimension.time.category.index)[0];
const esVal = (cc) => {
  const i = es.dimension.geo.category.index[esCode(cc)];
  return i == null ? null : (es.value[i] ?? null);
};

// Bank Światowy: ISO2 → wartość z ostatniego dostępnego roku
async function wb(indicator) {
  const j = await (await fetch(`https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&mrnev=1&per_page=400`, ua)).json();
  const out = new Map();
  for (const r of j[1] ?? []) if (r.value != null) out.set(r.country.id.toLowerCase(), { v: r.value, year: r.date });
  return out;
}
const [ppp, fx] = await Promise.all([wb('PA.NUS.PRVT.PP'), wb('PA.NUS.FCRF')]);
// strefa euro: kurs EUR dla krajów euro (Bank Światowy podaje go przy członkach strefy)
const wbVal = (cc) => {
  const p = ppp.get(cc);
  const f = fx.get(cc) ?? fx.get('xc'); // XC = strefa euro
  return p && f ? { v: p.v / f.v, year: p.year } : null;
};

const plEs = esVal('pl');
const plWb = wbVal('pl');
const levels = {};
for (const cc of countries.sort()) {
  const e = esVal(cc);
  if (e != null && plEs) {
    levels[cc] = [Math.round((e / plEs) * 100) / 100, `Eurostat ${esYear}`];
    continue;
  }
  const w = wbVal(cc);
  if (w && plWb) levels[cc] = [Math.round((w.v / plWb.v) * 100) / 100, `Bank Światowy ${w.year}`];
  else console.log(`✖ ${cc}: brak danych`);
}

writeFileSync(
  OUT,
  `/**
 * Poziom cen konsumpcyjnych w kraju względem Polski (1 = jak w Polsce, 1,5 = o połowę drożej),
 * generowane przez scripts/build-price-levels.mjs. Klucz: kod kraju (ISO, małe litery).
 */
export const PRICE_LEVEL: Record<string, [level: number, source: string]> = {
${Object.entries(levels)
  .map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`)
  .join('\n')}
};
`,
);
console.log(Object.entries(levels).map(([k, [v]]) => `${k} ${v}`).join(', '));
