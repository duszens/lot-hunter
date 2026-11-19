/**
 * Normy pogodowe dla kierunków: średnia temperatura maksymalna, liczba dni z opadem (≥ 1 mm)
 * i godziny słońca dziennie — dla każdego miesiąca, z 5 lat archiwum Open-Meteo (2020–2024).
 * Wynik: shared/climate.ts (CLIMATE: { IATA: [[tmax, dni deszczowe w miesiącu, h słońca/dzień] × 12] }).
 *
 * Normy się nie zmieniają, więc skrypt uruchamia się ręcznie, gdy pojawią się nowe kierunki
 * (pobiera tylko brakujące): `node scripts/build-climate.mjs [adres pliku danych strony]`
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../shared/climate.ts', import.meta.url);
const SRC = process.argv[2] ?? 'https://lot-hunter.xyz/data/lot-hunter.json';

// adres strony albo lokalny plik (np. po `npm run export -- --out /tmp/x`)
const data = /^https?:/.test(SRC)
  ? await (await fetch(SRC, { headers: { 'user-agent': 'Mozilla/5.0 (lot-hunter climate)' } })).json()
  : JSON.parse(readFileSync(SRC, 'utf8'));
// istniejące wpisy: każda linia "  KOD: [[...]],"
const climate = {};
if (existsSync(OUT)) {
  for (const m of readFileSync(OUT, 'utf8').matchAll(/^  ([A-Z]{3}): (\[.*\]),$/gm)) climate[m[1]] = JSON.parse(m[2]);
}
const save = () =>
  writeFileSync(
    OUT,
    `/**
 * Normy pogodowe kierunków (archiwum Open-Meteo 2020–2024), generowane przez scripts/build-climate.mjs.
 * Dla każdego miesiąca (styczeń = 0): [średnia temp. maks. °C, dni z opadem ≥ 1 mm w miesiącu, godziny słońca dziennie].
 */
export type MonthClimate = [number, number, number];

export const CLIMATE: Record<string, MonthClimate[]> = {
${Object.keys(climate)
  .sort()
  .map((k) => `  ${k}: ${JSON.stringify(climate[k])},`)
  .join('\n')}
};
`,
  );
const todo = [...data.meta.destinations, ...(data.meta.viaDestinations ?? [])].filter((d) => d.lat != null && !climate[d.code]);
console.log(`kierunków: ${data.meta.destinations.length}, do pobrania: ${todo.length}`);

const round1 = (x) => Math.round(x * 10) / 10;
for (const d of todo) {
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${d.lat}&longitude=${d.lon}` +
    '&start_date=2020-01-01&end_date=2024-12-31&daily=temperature_2m_max,precipitation_sum,sunshine_duration&timezone=UTC';
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, { headers: { 'user-agent': 'lot-hunter/0.1' } });
    if (res.ok) break;
    console.log(`  ${d.code}: HTTP ${res.status}, ponawiam`);
    await new Promise((r) => setTimeout(r, 15000 * (attempt + 1)));
  }
  if (!res.ok) {
    console.log(`✖ ${d.code} pominięty`);
    continue;
  }
  const { daily } = await res.json();
  const m = Array.from({ length: 12 }, () => ({ t: [], rain: 0, sun: [], days: 0 }));
  daily.time.forEach((day, i) => {
    const x = m[Number(day.slice(5, 7)) - 1];
    if (daily.temperature_2m_max[i] != null) x.t.push(daily.temperature_2m_max[i]);
    if ((daily.precipitation_sum[i] ?? 0) >= 1) x.rain++;
    if (daily.sunshine_duration[i] != null) x.sun.push(daily.sunshine_duration[i] / 3600);
    x.days++;
  });
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  climate[d.code] = m.map((x) => [round1(avg(x.t)), Math.round((x.rain / x.days) * 30), round1(avg(x.sun))]);
  console.log(`✔ ${d.code} ${d.city}: lipiec ${climate[d.code][6][0]}°C, styczeń ${climate[d.code][0][0]}°C`);
  save();
  await new Promise((r) => setTimeout(r, 1200));
}
console.log(`shared/climate.ts: ${Object.keys(climate).length} kierunków`);
