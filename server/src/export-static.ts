/**
 * `npm run export` — zapisuje dane dla statycznej wersji strony do web/dist/data/lot-hunter.json.
 * Uruchamiane przez GitHub Actions po skanie i budowie strony (`npm run build:static`).
 * `--scan` najpierw pobiera świeże ceny (wtedy plik zawiera też status źródeł).
 * Opcja `--out <katalog>` zmienia katalog docelowy.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './config.ts';
import { db } from './db.ts';
import { loadDataset } from './deals.ts';
import { buildMeta } from './meta.ts';
import { lastScan, runScan, scanState } from './scanner.ts';
import { encodeRoutes, encodeStatic, isHomeRoute, type HubsFile } from '../../shared/static-data.ts';
import { findDeals } from '../../shared/engine.ts';
import { todayPL } from './dates.ts';
import { config } from './config.ts';
import { writeShareCards } from './share.ts';
import { fetchFx } from './fx.ts';
import { writeSeoPages } from './seo.ts';
import { writeFeeds } from './feeds.ts';
import { backfill, leadCurve, recordToday, writeHistory } from './route-history.ts';
import { trainForecast } from './forecast.ts';
import { writeReport } from './report.ts';

const outIdx = process.argv.indexOf('--out');
const outDir = resolve(outIdx > 0 ? process.argv[outIdx + 1] : resolve(ROOT, 'web/dist'), 'data');

if (process.argv.includes('--scan')) {
  const res = await runScan((m) => console.log(m));
  const fr = scanState.providers.ryanair;
  if (!res.ok || !fr?.ok || fr.routes === 0) {
    // stare ceny zostają na stronie; błąd zadania wyśle powiadomienie z GitHuba
    console.error('✖ Skan nieudany (Ryanair nie zwrócił danych) — nie publikuję.');
    process.exit(1);
  }
}

const meta = buildMeta();
const last = lastScan();
if (!meta.fareCount || !last) {
  console.error('✖ Brak cen w bazie — nie nadpisuję strony pustymi danymi.');
  process.exit(1);
}

// kursy walut (siła złotego w krajach docelowych) — błąd NBP nie blokuje publikacji
// (ostatnie udane kursy w data/fx.json — przy przerwie w API NBP pokazujemy je zamiast niczego)
{
  const fxCache = resolve(dirname(config.dbPath), 'fx.json');
  try {
    meta.fx = await fetchFx(meta.countries.map((c) => c.code));
    writeFileSync(fxCache, JSON.stringify(meta.fx));
    console.log(`✔ Kursy NBP: ${Object.keys(meta.fx).length} krajów`);
  } catch (e) {
    try {
      meta.fx = JSON.parse(readFileSync(fxCache, 'utf8'));
      console.error(`✖ Kursy NBP: ${(e as Error).message} — używam ostatnich zapisanych kursów`);
    } catch {
      console.error(`✖ Kursy NBP: ${(e as Error).message}`);
    }
  }
}

const dataset = loadDataset();

// karty udostępniania dla najlepszych okazji (domyślne filtry strony) i obrazek strony głównej
const SITE_URL = (process.env.SITE_URL || 'https://lot-hunter.xyz').replace(/\/$/, '');
const today = todayPL();
const base = {
  origins: config.homeOrigins,
  tripType: 'return' as const,
  minNights: 2,
  maxNights: 7,
  mixAirports: true,
  minDiscount: 0.25,
  perRoute: 3,
  sort: 'score' as const,
  limit: 120,
};
const top = findDeals(dataset, base, today).deals;
const cards = [...top.slice(0, 30), ...findDeals(dataset, { ...base, tripType: 'openjaw' }, today).deals.slice(0, 5)];
try {
  const t0 = Date.now();
  meta.shared = writeShareCards(resolve(outDir, '..'), cards, top, dataset.airports, config.homeOrigins, SITE_URL);
  console.log(`✔ Karty udostępniania: ${meta.shared.length} w ${Date.now() - t0} ms`);
} catch (e) {
  console.error(`✖ Karty udostępniania: ${(e as Error).message}`);
}

// historia ceny trasy (dzienny zapis + odtworzenie brakujących dni z historii zmian)
try {
  const histOrigins = [...config.origins, ...config.farOrigins];
  const n = backfill(today, histOrigins);
  recordToday(today, histOrigins);
  const lead = leadCurve({ ...dataset, calendars: new Map([...dataset.calendars, ...(dataset.far ?? [])]), baselines: new Map([...dataset.baselines, ...(dataset.farBaselines ?? [])]) }, today, histOrigins);
  let forecast;
  try {
    const t0 = Date.now();
    forecast = trainForecast(today, histOrigins);
    console.log(`✔ Prognoza cen: ${forecast ? `horyzonty ${Object.keys(forecast.cells).join(', ') || 'brak (za mało dni)'}` : 'brak danych'} w ${Date.now() - t0} ms`);
  } catch (e) {
    console.error(`✖ Prognoza cen: ${(e as Error).message}`);
  }
  const h = writeHistory(outDir, today, histOrigins, lead, forecast);
  console.log(`✔ Historia cen tras: ${h.routes} tras, ${h.days} dni${n ? ` (odtworzono ${n} wpisów)` : ''}, ${Math.round(h.bytes / 1024)} KB`);
} catch (e) {
  console.error(`✖ Historia cen tras: ${(e as Error).message}`);
}

// kanały RSS i okazja dnia
try {
  meta.dealOfDay = writeFeeds(resolve(outDir, '..'), dataset, today, SITE_URL, meta.shared ?? []);
  console.log(`✔ Kanały RSS; okazja dnia: ${meta.dealOfDay ? `${meta.dealOfDay.city} ${meta.dealOfDay.price} zł` : 'brak'}`);
} catch (e) {
  console.error(`✖ RSS: ${(e as Error).message}`);
}

// raport tygodniowy (raport.html)
try {
  writeReport(resolve(outDir, '..'), dataset, meta, today, SITE_URL);
  console.log('✔ Raport cen (raport.html)');
} catch (e) {
  console.error(`✖ Raport: ${(e as Error).message}`);
}

// dalsze lotniska wylotu (pociągiem) i loty między kierunkami — osobne pliki, wczytywane na żądanie
const sideFile = (cal: typeof dataset.calendars | undefined, name: string, baselines?: Map<string, number>) => {
  const f = encodeStatic({ ...dataset, calendars: cal ?? new Map(), baselines: baselines ?? new Map() }, meta);
  const out: HubsFile & { baselines?: Record<string, number> } = { version: 1, generatedAt: f.generatedAt, providers: f.providers, routes: f.routes };
  if (baselines) out.baselines = f.baselines;
  const j = JSON.stringify(out);
  writeFileSync(resolve(outDir, name), j);
  return `${Object.keys(f.routes).length} tras, gzip ${Math.round(gzipSync(j).length / 1024)} KB`;
};
console.log(`✔ far.json: ${sideFile(dataset.far, 'far.json', dataset.farBaselines)}`);
console.log(`✔ pairs.json: ${sideFile(dataset.pairs, 'pairs.json')}`);

// plik główny: trasy z/do naszych lotnisk; odcinki z lotnisk przesiadkowych osobno (wczytywane na żądanie)
const file = encodeStatic(dataset, meta, (key) => isHomeRoute(key, config.origins));
const json = JSON.stringify(file);
mkdirSync(outDir, { recursive: true });
const target = resolve(outDir, 'lot-hunter.json');
writeFileSync(target, json);
const hubsAll = encodeStatic(dataset, meta, (key) => !isHomeRoute(key, config.origins));
const hubs: HubsFile = { version: 1, generatedAt: hubsAll.generatedAt, providers: hubsAll.providers, routes: hubsAll.routes };
// bilety z przesiadką (jedna rezerwacja) — razem z odcinkami przesiadek, bo potrzebne tylko w tym trybie
if (dataset.tickets?.size) {
  hubs.tickets = encodeRoutes(dataset.tickets, hubs.providers);
  hubs.ticketBaselines = Object.fromEntries([...(dataset.ticketBaselines ?? [])].map(([k, v]) => [k, Math.round(v * 100) / 100]));
}
const hubsJson = JSON.stringify(hubs);
writeFileSync(resolve(outDir, 'hubs.json'), hubsJson);

// strony dla wyszukiwarek: dojazdy z lotnisk (statyczny HTML), sitemap.xml, robots.txt
try {
  const n = writeSeoPages(resolve(outDir, '..'), dataset, meta, SITE_URL, config.homeOrigins);
  console.log(`✔ Strony dojazdów z lotnisk: ${n}, sitemap.xml, robots.txt`);
} catch (e) {
  console.error(`✖ Strony SEO: ${(e as Error).message}`);
}

// scal WAL z bazą, żeby cache GitHub Actions zawierał komplet danych
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');

const kb = (n: number) => `${Math.round(n / 1024)} KB`;
console.log(
  `✔ ${target}: ${Object.keys(file.routes).length} kierunków, ${meta.fareCount} cen, ` +
    `${kb(json.length)} (gzip ${kb(gzipSync(json).length)}); przesiadki: ${Object.keys(hubs.routes).length} odcinków, ` +
    `${Object.keys(hubs.tickets ?? {}).length} tras z biletem z przesiadką, ` +
    `gzip ${kb(gzipSync(hubsJson).length)}`,
);
