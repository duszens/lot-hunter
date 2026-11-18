/**
 * `npm run export` — zapisuje dane dla statycznej wersji strony do web/dist/data/lot-hunter.json.
 * Uruchamiane przez GitHub Actions po skanie i budowie strony (`npm run build:static`).
 * `--scan` najpierw pobiera świeże ceny (wtedy plik zawiera też status źródeł).
 * Opcja `--out <katalog>` zmienia katalog docelowy.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './config.ts';
import { db } from './db.ts';
import { loadDataset } from './deals.ts';
import { buildMeta } from './meta.ts';
import { lastScan, runScan, scanState } from './scanner.ts';
import { encodeStatic } from '../../shared/static-data.ts';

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

const file = encodeStatic(loadDataset(), meta);
const json = JSON.stringify(file);
mkdirSync(outDir, { recursive: true });
const target = resolve(outDir, 'lot-hunter.json');
writeFileSync(target, json);

// scal WAL z bazą, żeby cache GitHub Actions zawierał komplet danych
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');

const kb = (n: number) => `${Math.round(n / 1024)} KB`;
console.log(
  `✔ ${target}: ${Object.keys(file.routes).length} kierunków, ${meta.fareCount} cen, ` +
    `${kb(json.length)} (gzip ${kb(gzipSync(json).length)})`,
);
