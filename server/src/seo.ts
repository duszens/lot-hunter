/**
 * Strony dla wyszukiwarek: statyczny HTML „Jak dojechać z lotniska do centrum” dla każdego lotniska docelowego
 * (lotnisko/<kod>.html), lista lotnisk (lotniska.html), sitemap.xml i robots.txt.
 *
 * Strona aplikacji (?lotnisko=BGY) renderuje się JavaScriptem, więc Google prawie jej nie widzi —
 * tu ta sama treść jest w zwykłym HTML, z linkiem do interaktywnej mapy i do okazji.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { transferOptions, TRANSFERS_ASOF, type TransferOption } from '../../shared/airport-transfers.ts';
import type { Dataset } from '../../shared/engine.ts';
import type { GeoAirport, Meta } from '../../shared/static-data.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const local = (o: TransferOption) =>
  o.price == null
    ? 'cena u przewoźnika'
    : o.price === 0
      ? 'za darmo'
      : `${o.estimated ? 'ok. ' : ''}${o.price.toLocaleString('pl-PL', { maximumFractionDigits: o.price < 10 && o.price % 1 ? 2 : 0 })} ${o.currency === 'PLN' ? 'zł' : o.currency}`;
const minutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const MODE: Record<string, string> = {
  train: 'pociąg',
  metro: 'metro',
  tram: 'tramwaj',
  bus: 'autobus',
  coach: 'autobus lotniskowy',
  ferry: 'tramwaj wodny',
  taxi: 'taksówka',
};
const FROM: Record<string, string> = { KTW: 'Katowic', KRK: 'Krakowa', WRO: 'Wrocławia', OSR: 'Ostrawy', RZE: 'Rzeszowa' };

const CSS = `
:root{color-scheme:dark;--bg:#0e151c;--panel:#131d26;--panel2:#1a2631;--line:#24323f;--ink:#e4ecf1;--ink2:#a9b8c4;--muted:#7d8f9d;--cyan:#5ad2e6;--green:#63db95}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--cyan)}header{border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header a{color:var(--ink2);text-decoration:none;font-weight:600}header a.brand{color:var(--ink);font-weight:800;font-size:19px}
main{max-width:860px;margin:0 auto;padding:20px 16px 48px}h1{font-size:28px;line-height:1.2;margin:8px 0 6px}
.lead{color:var(--ink2);margin:0 0 18px}.opts{list-style:none;padding:0;margin:0;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.opts li{display:flex;justify-content:space-between;gap:12px;padding:12px 14px;border-top:1px solid var(--line)}.opts li:first-child{border-top:0}
.opts b{display:block}.opts small{color:var(--ink2)}.price{text-align:right;white-space:nowrap}.price small{display:block;color:var(--muted)}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}.btn{display:inline-block;padding:9px 14px;border-radius:8px;font-weight:700;text-decoration:none}
.btn.primary{background:var(--cyan);color:var(--bg)}.btn.ghost{border:1px solid var(--cyan)}
.note{color:var(--muted);font-size:14px}.grid{columns:3 220px;gap:24px}.grid h2{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:14px 0 4px}
.grid ul{list-style:none;padding:0;margin:0 0 8px;break-inside:avoid}.grid li{padding:2px 0}.grid span{color:var(--muted);font-size:14px}
`;

function page(opts: { title: string; description: string; canonical: string; body: string; depth: number; jsonLd?: unknown }) {
  const up = opts.depth ? '../' : './';
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<link rel="canonical" href="${esc(opts.canonical)}">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#0e151c">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Lot Hunter">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:url" content="${esc(opts.canonical)}">
<meta property="og:image" content="${esc(new URL(`${up}og.png`, opts.canonical).href)}">
<style>${CSS}</style>
${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header><a class="brand" href="${up}">Lot Hunter</a><a href="${up}">Okazje lotnicze</a><a href="${up}lotniska.html">Z lotniska do miasta</a></header>
<main>
${opts.body}
</main>
</body>
</html>
`;
}

/** Najtańszy lot w jedną stronę z naszych głównych lotnisk do kierunku (zł) i skąd. */
function cheapestFlight(data: Dataset, code: string, homes: string[]) {
  let best: { price: number; from: string } | null = null;
  for (const h of homes) {
    for (const f of data.calendars.get(`${h}-${code}`)?.values() ?? []) {
      if (!best || f.price < best.price) best = { price: f.price, from: h };
    }
  }
  return best;
}

export function writeSeoPages(outRoot: string, data: Dataset, meta: Meta, siteUrl: string, homeOrigins: string[]) {
  const site = siteUrl.replace(/\/$/, '');
  const seen = new Map<string, GeoAirport>();
  for (const a of [...meta.destinations, ...(meta.viaDestinations ?? [])]) if (!seen.has(a.code)) seen.set(a.code, a);
  const airports = [...seen.values()]
    .map((a) => ({ a, t: transferOptions(a.code, a, meta.fx) }))
    .filter((x): x is { a: GeoAirport; t: NonNullable<typeof x.t> } => x.t != null)
    .sort((x, y) => x.a.country.localeCompare(y.a.country, 'pl') || x.a.city.localeCompare(y.a.city, 'pl'));

  mkdirSync(resolve(outRoot, 'lotnisko'), { recursive: true });
  const urls: string[] = [`${site}/`, `${site}/lotniska.html`];

  for (const { a, t } of airports) {
    const slug = a.code.toLowerCase();
    const url = `${site}/lotnisko/${slug}.html`;
    urls.push(url);
    const pub = t.options.filter((o) => o.mode !== 'taxi' && o.price != null);
    const cheapest = pub.length ? pub.reduce((x, y) => ((y.pln ?? y.price!) < (x.pln ?? x.price!) ? y : x)) : t.options[0];
    const fastest = t.options.reduce((x, y) => (y.minutes < x.minutes ? y : x));
    const flight = cheapestFlight(data, a.code, homeOrigins);
    const title = `Lotnisko ${a.city} (${a.code}) — jak dojechać do centrum: ${MODE[cheapest.mode]} ${local(cheapest)}, ${minutes(cheapest.minutes)}`;
    const description =
      `Dojazd z lotniska ${a.name} do centrum (${t.center.name}): ` +
      t.options.map((o) => `${MODE[o.mode]} ${o.name} ${minutes(o.minutes)}, ${local(o)}`).join('; ') +
      '. Ceny biletów, czas przejazdu i trasa do hotelu.';
    const items = t.options
      .map(
        (o) => `<li><span><b>${esc(o.name)}</b><small>${esc(MODE[o.mode])} ${o.mode === 'taxi' ? 'do' : 'do przystanku'} ${esc(o.to)}, ${minutes(o.minutes)}</small></span>
<span class="price"><b>${esc(local(o))}</b>${o.pln != null && o.currency !== 'PLN' && o.price ? `<small>≈ ${zl(o.pln)}${o.mode === 'taxi' ? ' za kurs' : ' za osobę'}</small>` : ''}</span></li>`,
      )
      .join('\n');
    const body = `
<p class="note"><a href="../lotniska.html">Wszystkie lotniska</a> › ${esc(a.country)}</p>
<h1>Z lotniska ${esc(a.city)} (${a.code}) do centrum</h1>
<p class="lead">Lotnisko ${esc(a.name)} → ${esc(t.center.name)}. Najtaniej: ${esc(MODE[cheapest.mode])} (${esc(cheapest.name)}) za ${esc(local(cheapest))}${
      cheapest.pln != null && cheapest.currency !== 'PLN' && cheapest.price ? ` (≈ ${zl(cheapest.pln)})` : ''
    }. Najszybciej: ${esc(MODE[fastest.mode])}, ${minutes(fastest.minutes)}.</p>
<ul class="opts">
${items}
</ul>
<div class="cta">
<a class="btn primary" href="../?lotnisko=${a.code}">Mapa dojazdu i trasa do hotelu</a>
<a class="btn ghost" href="../?cel=${a.code}${a.via && !a.from ? '&amp;typ=connect' : ''}">Okazje lotnicze: ${esc(a.city)}</a>
</div>
${
  flight
    ? `<p>Loty do ${esc(a.city)}: od <b>${zl(flight.price)}</b> w jedną stronę z ${FROM[flight.from] ?? flight.from} (najtańszy termin w najbliższych miesiącach, cena sprawdzona ${meta.lastScan ? new Date(meta.lastScan.finishedAt).toLocaleDateString('pl-PL') : 'niedawno'}).</p>`
    : a.via
      ? `<p>Do ${esc(a.city)} nie ma lotu bezpośredniego z Katowic ani Krakowa — Lot Hunter szuka połączeń z przesiadką.</p>`
      : ''
}
<p class="note">Ceny biletów w jedną stronę, orientacyjne (${TRANSFERS_ASOF}); przewoźnicy je zmieniają — sprawdź przed podróżą.
Taksówka bez stałej stawki to szacunek z odległości i poziomu cen w kraju. Kursy walut: NBP.</p>`;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Z lotniska do miasta', item: `${site}/lotniska.html` },
        { '@type': 'ListItem', position: 2, name: `${a.city} (${a.code})`, item: url },
      ],
    };
    writeFileSync(resolve(outRoot, 'lotnisko', `${slug}.html`), page({ title, description: description.slice(0, 300), canonical: url, body, depth: 1, jsonLd }));
  }

  // lista lotnisk wg kraju
  const byCountry = new Map<string, typeof airports>();
  for (const x of airports) byCountry.set(x.a.country, [...(byCountry.get(x.a.country) ?? []), x]);
  const list = [...byCountry.entries()]
    .map(
      ([country, aps]) =>
        `<ul><h2>${esc(country)}</h2>${aps
          .map(({ a, t }) => {
            const pub = t.options.filter((o) => o.mode !== 'taxi' && o.price != null);
            const c = pub.length ? pub.reduce((x, y) => ((y.pln ?? y.price!) < (x.pln ?? x.price!) ? y : x)) : t.options[0];
            return `<li><a href="lotnisko/${a.code.toLowerCase()}.html">${esc(a.city)}</a> <span>${a.code} · ${esc(MODE[c.mode])} ${esc(local(c))}</span></li>`;
          })
          .join('')}</ul>`,
    )
    .join('\n');
  writeFileSync(
    resolve(outRoot, 'lotniska.html'),
    page({
      title: 'Z lotniska do miasta — dojazdy z ' + airports.length + ' lotnisk, ceny biletów | Lot Hunter',
      description: `Jak dojechać z lotniska do centrum: pociągi, autobusy, metro i taksówki z ${airports.length} lotnisk w Europie i okolicach. Czas przejazdu i ceny biletów w złotych.`,
      canonical: `${site}/lotniska.html`,
      depth: 0,
      body: `<h1>Z lotniska do miasta</h1>
<p class="lead">Czym dojechać z lotniska do centrum, ile trwa przejazd i ile kosztuje bilet — ${airports.length} lotnisk, do których latamy z Katowic i Krakowa.
<a href="./?lotniska">Wersja z wyszukiwarką i mapami</a>.</p>
<div class="grid">${list}</div>
<p class="note">Ceny orientacyjne (${TRANSFERS_ASOF}).</p>`,
    }),
  );

  const today = new Date().toISOString().slice(0, 10);
  writeFileSync(
    resolve(outRoot, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`)
      .join('\n')}\n</urlset>\n`,
  );
  writeFileSync(
    resolve(outRoot, 'robots.txt'),
    // /o/ (karty udostępniania) zostaje dostępne — podglądy linków (np. Twitter) respektują robots.txt
    `User-agent: *\nAllow: /\nDisallow: /data/\n\nSitemap: ${site}/sitemap.xml\n`,
  );
  return airports.length;
}
