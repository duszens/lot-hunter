/**
 * Temperatura morza przy kierunkach: średnia z każdego miesiąca, archiwum Open-Meteo Marine (2022–2024, nowe kierunki: 2024).
 * Wynik: shared/sea.ts (SEA: { IATA: [temp. wody °C × 12] }) — tylko miasta nad morzem.
 *
 * Model morski nie ma danych nad lądem, więc sprawdzamy punkt lotniska i 8 punktów ok. 15 km dookoła;
 * jeśli żaden nie leży na morzu, kierunek nie jest nadmorski (np. Madryt, Mediolan, Londyn).
 * Uruchamiany ręcznie, gdy pojawią się nowe kierunki (pobiera tylko brakujące):
 * `node scripts/build-sea.mjs [adres albo plik danych strony]`
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../shared/sea.ts', import.meta.url);
const SRC = process.argv[2] ?? 'https://lot-hunter.xyz/data/lot-hunter.json';
const data = /^https?:/.test(SRC)
  ? await (await fetch(SRC, { headers: { 'user-agent': 'Mozilla/5.0 (lot-hunter sea)' } })).json()
  : JSON.parse(readFileSync(SRC, 'utf8'));

// istniejące wpisy: "  KOD: [...]," albo "  KOD: null," (sprawdzony, w głębi lądu)
const sea = {};
if (existsSync(OUT)) {
  for (const m of readFileSync(OUT, 'utf8').matchAll(/^  ([A-Z]{3}): (\[.*\]|null),$/gm)) sea[m[1]] = JSON.parse(m[2]);
}
const save = () =>
  writeFileSync(
    OUT,
    `/**
 * Temperatura morza przy kierunkach (Open-Meteo Marine 2022–2024), generowane przez scripts/build-sea.mjs.
 * Dla każdego miesiąca (styczeń = 0) średnia temperatura wody °C; null = miasto nie leży nad morzem.
 */
export const SEA: Record<string, number[] | null> = {
${Object.keys(sea)
  .sort()
  .map((k) => `  ${k}: ${JSON.stringify(sea[k])},`)
  .join('\n')}
};
`,
  );

const todo = [...data.meta.destinations, ...(data.meta.viaDestinations ?? [])].filter((d) => d.lat != null && !(d.code in sea));
console.log(`kierunków: ${data.meta.destinations.length}, do pobrania: ${todo.length}`);

const R = 0.15; // ok. 15 km
const ring = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R], [R, R], [R, -R], [-R, R], [-R, -R]];
const round1 = (x) => Math.round(x * 10) / 10;
const hasData = (l) => l.daily?.sea_surface_temperature_mean?.filter((x) => x != null).length > 300;

// Open-Meteo liczy zapytanie wg liczby punktów i dni — najpierw sam punkt lotniska, okolica tylko gdy trzeba
async function query(pts) {
  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${pts.map((p) => p[0]).join(',')}` +
    `&longitude=${pts.map((p) => p[1]).join(',')}` +
    '&start_date=2024-01-01&end_date=2024-12-31&daily=sea_surface_temperature_mean&timezone=UTC';
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'user-agent': 'lot-hunter/0.1' }, signal: AbortSignal.timeout(30000) }).catch(
      (e) => ({ ok: false, status: e.message }),
    );
    if (res.ok) {
      const body = await res.json();
      return Array.isArray(body) ? body : [body];
    }
    if (res.status === 429) throw new Error('limit zapytań Open-Meteo — uruchom ponownie za godzinę');
    console.log(`  HTTP ${res.status}, ponawiam`);
    await new Promise((r) => setTimeout(r, 10000 * (attempt + 1)));
  }
  return null;
}

const r2 = (x) => Math.round(x * 100) / 100;
for (const d of todo) {
  const pts = ring.map(([a, b]) => [r2(d.lat + a), r2(d.lon + b / Math.cos((d.lat * Math.PI) / 180))]);
  let locs;
  try {
    locs = await query(pts.slice(0, 1));
    if (locs && !locs.some(hasData)) locs = await query(pts.slice(1));
  } catch (e) {
    console.log(`✖ ${e.message}`);
    break;
  }
  if (!locs) {
    console.log(`✖ ${d.code} pominięty`);
    continue;
  }
  const hit = locs.find(hasData);
  if (!hit) {
    sea[d.code] = null;
    console.log(`· ${d.code} ${d.city}: w głębi lądu`);
  } else {
    const m = Array.from({ length: 12 }, () => []);
    hit.daily.time.forEach((day, i) => {
      const v = hit.daily.sea_surface_temperature_mean[i];
      if (v != null) m[Number(day.slice(5, 7)) - 1].push(v);
    });
    sea[d.code] = m.map((xs) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null));
    console.log(`✔ ${d.code} ${d.city}: sierpień ${sea[d.code][7]}°C, luty ${sea[d.code][1]}°C`);
  }
  save();
  await new Promise((r) => setTimeout(r, 1500));
}
save();
console.log(`shared/sea.ts: ${Object.values(sea).filter(Boolean).length} nadmorskich z ${Object.keys(sea).length}`);
