/**
 * Karty udostępniania: obrazek 1200×630 (mapa z trasą, miasto, cena, rabat) i mała strona HTML
 * z tagami Open Graph, która przekierowuje na stronę główną z otwartą okazją.
 * Facebook i Messenger nie uruchamiają JavaScriptu, więc podgląd musi być w statycznym HTML.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { geoConicConformal, geoPath } from 'd3-geo';
import type { FeatureCollection, MultiPolygon } from 'geojson';
import { ROOT } from './config.ts';
import { shareSlug } from '../../shared/share.ts';
import type { Airport, Deal } from '../../shared/engine.ts';

const W = 1200;
const H = 630;
const FONT = 'DejaVu Sans';
// rysujemy w 1200×630, zapisujemy w 600×315 (minimum Facebooka dla dużego podglądu) — 4× mniejsze pliki
const OUT_W = 600;

const basemap = JSON.parse(readFileSync(resolve(ROOT, 'web/src/assets/basemap.json'), 'utf8')) as FeatureCollection<MultiPolygon>;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const day = (s: string) =>
  new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${s}T12:00:00Z`)).replace('.', '');
const nights = (n: number) => (n === 1 ? '1 noc' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} noce` : `${n} nocy`);

type LonLat = [number, number];

/** „z Krakowa”, „z Katowic” — dopełniacz miast wylotu. */
const FROM: Record<string, string> = { KTW: 'Katowic', KRK: 'Krakowa' };
const fromCity = (code: string, city: string) => FROM[code] ?? city;

function mapSvg(points: LonLat[], routes: { from: LonLat; to: LonLat; dashed?: boolean }[], dots: { at: LonLat; kind: 'home' | 'dest' | 'deal'; r?: number }[], box: [[number, number], [number, number]]) {
  const projection = geoConicConformal()
    .parallels([35, 65])
    .rotate([-14, 0])
    .fitExtent(box, { type: 'MultiPoint', coordinates: points });
  const path = geoPath(projection);
  const countries = basemap.features
    .map((f) => `<path d="${path(f) ?? ''}" fill="${String(f.id) === '616' ? '#2a4053' : '#1d2c38'}" stroke="#3b5163" stroke-width="1"/>`)
    .join('');
  const lines = routes
    .map(
      (r) =>
        `<path d="${path({ type: 'LineString', coordinates: [r.from, r.to] }) ?? ''}" fill="none" stroke="#f25cd0" stroke-width="${r.dashed ? 3 : 6}" stroke-linecap="round" ${r.dashed ? 'stroke-dasharray="10 10"' : ''}/>`,
    )
    .join('');
  const circles = dots
    .map((d) => {
      const [x, y] = projection(d.at) ?? [0, 0];
      if (d.kind === 'home') return `<circle cx="${x}" cy="${y}" r="9" fill="#e4ecf1" stroke="#0e151c" stroke-width="4"/>`;
      if (d.kind === 'deal') return `<circle cx="${x}" cy="${y}" r="${d.r ?? 7}" fill="#5ad2e6" fill-opacity="0.85" stroke="#0e151c" stroke-width="2"/>`;
      return `<circle cx="${x}" cy="${y}" r="24" fill="none" stroke="#f25cd0" stroke-width="4"/><circle cx="${x}" cy="${y}" r="13" fill="#f25cd0" stroke="#0e151c" stroke-width="3"/>`;
    })
    .join('');
  return countries + lines + circles;
}

// płaskie kolory (bez gradientów) — PNG kompresuje się kilka razy lepiej
const SPLIT = 620; // lewa część: tekst na jednolitym tle, prawa: mapa
const frame = (map: string, text: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><clipPath id="m"><rect x="${SPLIT}" width="${W - SPLIT}" height="${H}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#0b1319"/>
<g clip-path="url(#m)">${map}</g>
<rect width="${SPLIT}" height="${H}" fill="#0e151c"/>
<line x1="${SPLIT}" x2="${SPLIT}" y1="0" y2="${H}" stroke="#24323f" stroke-width="2"/>
${text}
</svg>`;

const render = (svg: string) =>
  new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: FONT }, fitTo: { mode: 'width', value: OUT_W } }).render().asPng();

function dealCard(d: Deal, airports: Map<string, Airport>) {
  const at = (code: string): LonLat | null => {
    const a = airports.get(code);
    return a?.lat != null && a.lon != null ? [a.lon, a.lat] : null;
  };
  const o = at(d.origin.code);
  const dest = at(d.destination.code);
  const back = d.returnTo ? at(d.returnTo.code) : null;
  const rf = d.returnFrom ? at(d.returnFrom.code) : null;
  const pts = [o, dest, back, rf].filter((x): x is LonLat => x != null);
  const routes = [
    ...(o && dest ? [{ from: o, to: dest }] : []),
    ...(rf && dest ? [{ from: dest, to: rf, dashed: true }] : []),
    ...((rf ?? dest) && back ? [{ from: (rf ?? dest)!, to: back, dashed: true }] : []),
  ];
  const map = mapSvg(pts, routes, [...(o ? [{ at: o, kind: 'home' as const }] : []), ...(dest ? [{ at: dest, kind: 'dest' as const }] : [])], [
    [SPLIT + 70, 90],
    [W - 70, H - 90],
  ]);

  const title = d.returnFrom ? `${d.destination.city} → ${d.returnFrom.city}` : d.destination.city;
  const titleSize = title.length > 18 ? 42 : title.length > 13 ? 54 : 72;
  const when = d.inbound
    ? `${day(d.outbound.date)} – ${day(d.inbound.date)} · ${nights(d.nights ?? 0)}`
    : day(d.outbound.date);
  const kind = d.inbound ? 'tam i z powrotem' : 'w jedną stronę';
  const hotel = d.hotel ? `z hotelem ${d.hotel.exact ? '' : 'ok. '}${zl(d.hotel.perPerson)} na osobę` : '';
  const svg = frame(map, `
<text x="64" y="92" font-family="${FONT}" font-size="26" font-weight="bold" fill="#5ad2e6" letter-spacing="3">LOT HUNTER</text>
<text x="64" y="${titleSize > 60 ? 200 : 190}" font-family="${FONT}" font-size="${titleSize}" font-weight="bold" fill="#e4ecf1">${esc(title)}</text>
<text x="64" y="250" font-family="${FONT}" font-size="28" fill="#a9b8c4">z ${esc(fromCity(d.origin.code, d.origin.city))} · ${esc(when)}</text>
<text x="64" y="380" font-family="${FONT}" font-size="104" font-weight="bold" fill="#e4ecf1">${esc(zl(d.price))}</text>
<text x="64" y="428" font-family="${FONT}" font-size="28" fill="#a9b8c4">${kind}, za osobę</text>
<text x="64" y="490" font-family="${FONT}" font-size="32" font-weight="bold" fill="#63db95">−${Math.round(d.discount * 100)}% <tspan font-weight="normal" fill="#a9b8c4">taniej niż zwykle (${esc(zl(d.typicalPrice))})</tspan></text>
${hotel ? `<text x="64" y="550" font-family="${FONT}" font-size="28" fill="#a9b8c4">${esc(hotel)}</text>` : ''}`);
  return render(svg);
}

function siteCard(deals: Deal[], airports: Map<string, Airport>, homes: string[]) {
  const best = new Map<string, Deal>();
  for (const d of deals) if (!best.has(d.destination.code) || d.score > best.get(d.destination.code)!.score) best.set(d.destination.code, d);
  const dots = [...best.values()].flatMap((d) => {
    const a = airports.get(d.destination.code);
    return a?.lat != null && a.lon != null ? [{ at: [a.lon, a.lat] as LonLat, kind: 'deal' as const, r: 5 + Math.min(d.discount, 0.7) * 10 }] : [];
  });
  const home = homes.flatMap((c) => {
    const a = airports.get(c);
    return a?.lat != null && a.lon != null ? [{ at: [a.lon, a.lat] as LonLat, kind: 'home' as const }] : [];
  });
  const map = mapSvg([...dots, ...home].map((x) => x.at), [], [...dots, ...home], [
    [SPLIT + 40, 50],
    [W - 40, H - 50],
  ]);
  const cheapest = Math.min(...deals.map((d) => d.price));
  const svg = frame(map, `
<text x="64" y="150" font-family="${FONT}" font-size="80" font-weight="bold" fill="#e4ecf1">Lot Hunter</text>
<text x="64" y="215" font-family="${FONT}" font-size="34" fill="#a9b8c4">Okazje lotnicze z Katowic i Krakowa</text>
<text x="64" y="330" font-family="${FONT}" font-size="30" fill="#e4ecf1">Tylko loty wyraźnie tańsze niż zwykle,</text>
<text x="64" y="372" font-family="${FONT}" font-size="30" fill="#e4ecf1">z hotelami na Twoje daty.</text>
<text x="64" y="490" font-family="${FONT}" font-size="34" font-weight="bold" fill="#5ad2e6">${best.size} kierunków z okazjami</text>
<text x="64" y="540" font-family="${FONT}" font-size="30" fill="#a9b8c4">tam i z powrotem już od ${esc(zl(cheapest))}</text>`);
  return render(svg);
}

/** Zapisuje o/<slug>.png + o/<slug>.html dla okazji i og.png dla strony głównej. Zwraca slugi. */
export function writeShareCards(outDir: string, deals: Deal[], allDeals: Deal[], airports: Map<string, Airport>, homes: string[], siteUrl: string) {
  const dir = resolve(outDir, 'o');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(outDir, 'og.png'), siteCard(allDeals, airports, homes));
  const slugs: string[] = [];
  for (const d of deals) {
    const slug = shareSlug(d.id);
    writeFileSync(resolve(dir, `${slug}.png`), dealCard(d, airports));
    const title = `${d.returnFrom ? `${d.destination.city} → ${d.returnFrom.city}` : d.destination.city}: ${zl(d.price)} ${d.inbound ? 'tam i z powrotem' : 'w jedną stronę'} (−${Math.round(d.discount * 100)}%)`;
    const desc = `Z ${fromCity(d.origin.code, d.origin.city)}, ${day(d.outbound.date)}${d.inbound ? ` – ${day(d.inbound.date)}` : ''}. Zwykle ${zl(d.typicalPrice)}.${d.hotel ? ` Z hotelem ${zl(d.hotel.perPerson)} na osobę.` : ''}`;
    const target = `../?okazja=${encodeURIComponent(d.id)}`;
    writeFileSync(
      resolve(dir, `${slug}.html`),
      `<!doctype html>
<html lang="pl"><head><meta charset="utf-8">
<title>${esc(title)} — Lot Hunter</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Lot Hunter">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${siteUrl}/o/${slug}.png">
<meta property="og:image:width" content="600"><meta property="og:image:height" content="315">
<meta property="og:url" content="${siteUrl}/o/${slug}.html">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<link rel="canonical" href="${siteUrl}/">
</head><body style="background:#0e151c;color:#e4ecf1;font-family:sans-serif">
<p><a href="${esc(target)}" style="color:#5ad2e6">${esc(title)}</a></p>
<script>location.replace(${JSON.stringify(target)})</script>
</body></html>
`,
    );
    slugs.push(slug);
  }
  return slugs;
}
