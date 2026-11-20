/**
 * Ikony aplikacji (PWA) z favicon.svg: 192 i 512 px oraz wersja „maskable” z marginesem bezpieczeństwa
 * (Android przycina ikonę do koła lub zaokrąglonego kwadratu). Uruchamiany ręcznie po zmianie logo:
 * `node web/scripts/build-icons.mjs`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const dir = new URL('../public/', import.meta.url);
const svg = readFileSync(new URL('favicon.svg', dir), 'utf8').trim();
// wersja pełnokolorowa bez zaokrągleń, logo w środkowych 70%
const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/<rect[^>]*\/>/, '');
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#0e151c"/><g transform="translate(4.8 4.8) scale(.7)">${inner}</g></svg>`;

for (const [name, src, size] of [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['icon-maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', maskable, 180],
]) {
  const png = new Resvg(src, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(name, dir), png);
  console.log(`✔ ${name} (${png.length} B)`);
}
