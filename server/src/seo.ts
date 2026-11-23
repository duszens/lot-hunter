/**
 * Strony dla wyszukiwarek: statyczny HTML „Jak dojechać z lotniska do centrum” dla każdego lotniska docelowego
 * (lotnisko/<kod>.html), lista lotnisk (lotniska.html), sitemap.xml i robots.txt.
 *
 * Strona aplikacji (?lotnisko=BGY) renderuje się JavaScriptem, więc Google prawie jej nie widzi —
 * tu ta sama treść jest w zwykłym HTML, z linkiem do interaktywnej mapy i do okazji.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { writeCollectionPages } from './seo-extra.ts';
import { writeToolPages } from './seo-tools.ts';
import { practicalLines } from '../../shared/country-tips.ts';
import { todayPL } from '../../shared/dates.ts';
import { resolve } from 'node:path';
import { transferOptions, TRANSFERS_ASOF, type TransferOption } from '../../shared/airport-transfers.ts';
import type { Dataset } from '../../shared/engine.ts';
import type { GeoAirport, Meta } from '../../shared/static-data.ts';
import { ALIASES, GUIDE_TITLES, GUIDES, KIND_LABEL, type CityGuide } from '../../shared/sights/index.ts';
import { wikiInfo } from '../../shared/sights/wiki.ts';
import { CLIMATE } from '../../shared/climate.ts';
import { bestSummary, monthRanges, monthsFor, type MonthInfo } from '../../shared/best-months.ts';
import { cityEn } from '../../shared/city-names.ts';

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const regionEn = (cc: string) => {
  try {
    return cc ? regionNames.of(cc.toUpperCase()) : undefined;
  } catch {
    return undefined;
  }
};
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
header a{color:var(--ink2);text-decoration:none;font-weight:600}
.sights{list-style:none;padding:0;margin:0;display:grid;gap:14px}.sights li{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden;display:grid;grid-template-columns:180px 1fr}
.sights img{width:100%;height:100%;object-fit:cover;display:block;min-height:120px}.sights .b{padding:12px 14px}.sights h2{font-size:19px;margin:2px 0 4px}
.g{color:var(--green);font-weight:700}.a{color:#f2b84b;font-weight:700}.best td,.best th{color:var(--ink)}.best th:first-child{color:var(--cyan)}.tbl{border-collapse:collapse;width:100%;margin:8px 0 18px;font-size:15px}.tbl th,.tbl td{border-top:1px solid var(--line);padding:6px 8px;text-align:left}.tbl thead th{color:var(--muted);font-weight:600;font-size:13px}
h2{font-size:19px;margin:22px 0 6px}.k{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.tip{color:var(--ink2);font-size:14px}.cr{font-size:11px;color:var(--muted)}
@media(max-width:600px){.sights li{grid-template-columns:1fr}.sights img{aspect-ratio:16/9;height:auto}}header a.brand{color:var(--ink);font-weight:800;font-size:19px}
main{max-width:860px;margin:0 auto;padding:20px 16px 48px}h1{font-size:28px;line-height:1.2;margin:8px 0 6px}
.lead{color:var(--ink2);margin:0 0 18px}.opts{list-style:none;padding:0;margin:0;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.opts li{display:flex;justify-content:space-between;gap:12px;padding:12px 14px;border-top:1px solid var(--line)}.opts li:first-child{border-top:0}
.opts b{display:block}.opts small{color:var(--ink2)}.price{text-align:right;white-space:nowrap}.price small{display:block;color:var(--muted)}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}.btn{display:inline-block;padding:9px 14px;border-radius:8px;font-weight:700;text-decoration:none}
.btn.primary{background:var(--cyan);color:var(--bg)}.btn.ghost{border:1px solid var(--cyan)}
.note{color:var(--muted);font-size:14px}.grid{columns:3 220px;gap:24px}.grid h2{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:14px 0 4px}
.grid ul{list-style:none;padding:0;margin:0 0 8px;break-inside:avoid}.grid li{padding:2px 0}.grid span{color:var(--muted);font-size:14px}
`;

function page(opts: {
  title: string;
  description: string;
  canonical: string;
  body: string;
  depth: number;
  jsonLd?: unknown;
  lang?: 'pl' | 'en';
  /** Wersje językowe tej strony (hreflang). */
  alternates?: { lang: string; href: string }[];
}) {
  const up = '../'.repeat(opts.depth) || './';
  const en = opts.lang === 'en';
  const nav = en
    ? `<a class="brand" href="${up}">Lot Hunter</a><a href="${up}en/flights.html">Cheap flights from Krakow &amp; Katowice</a><a href="${up}">Deals (Polish)</a>`
    : `<a class="brand" href="${up}">Lot Hunter</a><a href="${up}">Okazje lotnicze</a><a href="${up}?planer">Planer podróży</a><a href="${up}?wycieczki">Wycieczki</a><a href="${up}tanie-loty.html">Tanie loty</a><a href="${up}raport.html">Raport cen</a><a href="${up}zobacz.html">Co zobaczyć</a><a href="${up}loty.html">Kierunki</a><a href="${up}lotniska.html">Z lotniska do miasta</a><a href="${up}?narzedzia">Narzędzia</a>`;
  return `<!doctype html>
<html lang="${en ? 'en' : 'pl'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<link rel="canonical" href="${esc(opts.canonical)}">
${(opts.alternates ?? []).map((x) => `<link rel="alternate" hreflang="${x.lang}" href="${esc(x.href)}">`).join('\n')}
<link rel="alternate" type="application/rss+xml" title="Lot Hunter" href="${esc(new URL(`${up}rss.xml`, opts.canonical).href)}">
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
<header>${nav}</header>
<main>
${opts.body}
</main>
</body>
</html>
`;
}

/** Dowolna strona w wyglądzie stron SEO (strony zbiorcze w seo-extra.ts). */
export const seoPage = (o: Parameters<typeof page>[0]) => page(o);

/** Strona raportu cen (raport.html) w wyglądzie stron SEO. */
export const reportPage = (o: { title: string; description: string; canonical: string; body: string; jsonLd?: unknown }) => page({ ...o, depth: 0 });

/** Tabela „Kiedy jechać”: 12 miesięcy z oceną, najlepsze wyróżnione. */
function monthsTable(rows: MonthInfo[], en = false) {
  const names = en
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  const sea = rows.some((r) => r.sea != null);
  const head = en
    ? `<th>month</th><th>°C by day</th><th>rainy days</th><th>sun</th>${sea ? '<th>sea °C</th>' : ''}<th>score</th>`
    : `<th>miesiąc</th><th>°C w dzień</th><th>dni z deszczem</th><th>słońce</th>${sea ? '<th>morze °C</th>' : ''}<th>ocena</th>`;
  const body = rows
    .map(
      (r) =>
        `<tr${r.best ? ' class="best"' : ''}><th>${names[r.month]}${r.best ? ' ★' : ''}</th><td>${Math.round(r.tmax)}</td><td>${r.rainDays}</td><td>${String(r.sunHours).replace('.', en ? '.' : ',')} h</td>${
          sea ? `<td>${r.sea != null ? Math.round(r.sea) : '—'}</td>` : ''
        }<td>${r.score}</td></tr>`,
    )
    .join('');
  return `<table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

const bestSummaryEn = (rows: MonthInfo[]) => {
  const best = rows.filter((r) => r.best);
  const t = Math.round(best.reduce((a, r) => a + r.tmax, 0) / best.length);
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const ranges = monthRanges(best.map((r) => r.month), true)
    .split(', ')
    .map((x) => x.split('–').map((m) => names[MONTHS_PL.indexOf(m)] ?? m).join('–'))
    .join(', ');
  return `Best time to visit: ${ranges} (around ${t}°C by day${best.some((r) => r.sea != null && r.sea >= 21) ? ', warm sea' : ''}).`;
};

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
  const urls: string[] = [`${site}/`, `${site}/lotniska.html`, `${site}/raport.html`];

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

  urls.push(...writeGuidePages(outRoot, site, [...seen.values()], data, homeOrigins));
  urls.push(...writeRoutePages(outRoot, site, [...seen.values()], data, homeOrigins, meta));
  urls.push(...writeCollectionPages(outRoot, data, meta, site, homeOrigins, todayPL()));
  urls.push(...writeToolPages(outRoot, data, meta, site, homeOrigins, todayPL()));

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

const img500 = (url?: string) => (url && url.includes('/thumb/') ? url.replace(/\/\d+px-/, '/500px-') : url);
const hours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h >= 7 ? 'cały dzień' : `${String(h).replace('.', ',')} h`);

/**
 * Przewodniki „Co warto zobaczyć”: zobacz/<kod>.html dla każdego kierunku z przewodnikiem i zobacz.html (lista).
 * Treść jak na stronie aplikacji (?zobacz=BCN), w zwykłym HTML dla wyszukiwarek, z danymi strukturalnymi.
 */
function writeGuidePages(outRoot: string, site: string, dests: GeoAirport[], data: Dataset, homes: string[]): string[] {
  mkdirSync(resolve(outRoot, 'zobacz'), { recursive: true });
  const urls: string[] = [];
  const done: { g: CityGuide; a: GeoAirport }[] = [];
  for (const g of Object.values(GUIDES)) {
    const a = dests.find((d) => d.code === g.code) ?? dests.find((d) => ALIASES[d.code] === g.code);
    if (!a) continue;
    const city = GUIDE_TITLES[g.code] ?? a.city;
    done.push({ g, a });
    const slug = g.code.toLowerCase();
    const url = `${site}/zobacz/${slug}.html`;
    urls.push(url);
    const flight = cheapestFlight(data, a.code, homes);
    const w = wikiInfo(g.code);
    const title = `Co warto zobaczyć: ${city} — ${g.sights.length} atrakcji, plan zwiedzania | Lot Hunter`;
    const description = `${g.intro} Najważniejsze: ${g.sights
      .slice(0, 5)
      .map((s) => s.name)
      .join(', ')}.`;
    const items = g.sights
      .map((s, i) => {
        const sw = wikiInfo(`${g.code}/${s.id}`);
        return `<li id="${s.id}">${sw?.img ? `<img src="${esc(img500(sw.img)!)}" alt="${esc(s.name)}" loading="lazy" width="500" height="333">` : '<span></span>'}
<div class="b"><span class="k">${i + 1}. ${esc(KIND_LABEL[s.kind])} · ${hours(s.hours)}</span><h2>${esc(s.name)}</h2><p>${esc(s.text)}</p>${s.tip ? `<p class="tip">💡 ${esc(s.tip)}</p>` : ''}
<p class="cr">${sw?.url ? `<a href="${esc(sw.url)}">Wikipedia</a>` : ''}${sw?.lat != null ? ` · <a href="https://www.google.com/maps/search/?api=1&amp;query=${sw.lat},${sw.lon}">mapa</a>` : ''}${sw?.img ? ` · fot. <a href="${esc(sw.file ?? '')}">${esc(sw.author ?? '')}</a>${sw.license ? `, ${esc(sw.license)}` : ''}` : ''}</p></div></li>`;
      })
      .join('\n');
    const body = `
<p class="note"><a href="../zobacz.html">Co warto zobaczyć</a> › ${esc(a.country)}</p>
<h1>Co warto zobaczyć: ${esc(city)}</h1>
<p class="lead">${esc(g.intro)}</p>
<div class="cta">
<a class="btn primary" href="../?planer&amp;cel=${a.code}">Zaplanuj wyjazd</a>
<a class="btn ghost" href="../?zobacz=${a.code}">Wersja interaktywna z mapą</a>
</div>
${flight ? `<p>Loty (${esc(city)}): od <b>${zl(flight.price)}</b> w jedną stronę z ${FROM[flight.from] ?? flight.from}. <a href="../?cel=${a.code}">Zobacz okazje</a>.</p>` : ''}
${(() => {
  const m = monthsFor(CLIMATE[a.code] ? a.code : g.code, a.lat, a.lon);
  return m ? `<p><b>Kiedy jechać.</b> ${esc(bestSummary(m))}${flight ? ` <a href="../loty/${a.code.toLowerCase()}.html">Pogoda i ceny lotów w każdym miesiącu</a>.` : ''}</p>` : '';
})()}
<ol class="sights">
${items}
</ol>
${(() => {
  const lines = practicalLines(a.countryCode);
  return lines.length ? `<h2>Praktycznie: ${esc(a.country)}</h2><ul>${lines.map((l) => `<li>${esc(l.text)}</li>`).join('')}</ul>` : '';
})()}
<p class="note">Opisy: Lot Hunter. Zdjęcia: Wikimedia Commons (autor i licencja przy zdjęciu)${w?.img ? `; zdjęcie miasta: <a href="${esc(w.file ?? '')}">${esc(w.author ?? '')}</a>` : ''}. Godziny otwarcia i ceny sprawdź przed wyjazdem.</p>`;
    const jsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Co warto zobaczyć: ${city}`,
        itemListElement: g.sights.map((s, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'TouristAttraction',
            name: s.name,
            description: s.text,
            ...(wikiInfo(`${g.code}/${s.id}`)?.lat != null
              ? { geo: { '@type': 'GeoCoordinates', latitude: wikiInfo(`${g.code}/${s.id}`)!.lat, longitude: wikiInfo(`${g.code}/${s.id}`)!.lon } }
              : {}),
          },
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Co warto zobaczyć', item: `${site}/zobacz.html` },
          { '@type': 'ListItem', position: 2, name: a.city, item: url },
        ],
      },
    ];
    writeFileSync(resolve(outRoot, 'zobacz', `${slug}.html`), page({ title, description: description.slice(0, 300), canonical: url, body, depth: 1, jsonLd }));
  }

  done.sort((x, y) => x.a.country.localeCompare(y.a.country, 'pl') || x.a.city.localeCompare(y.a.city, 'pl'));
  const byCountry = new Map<string, typeof done>();
  for (const x of done) byCountry.set(x.a.country, [...(byCountry.get(x.a.country) ?? []), x]);
  const list = [...byCountry.entries()]
    .map(
      ([country, xs]) =>
        `<ul><h2>${esc(country)}</h2>${xs
          .map(({ g, a }) => `<li><a href="zobacz/${g.code.toLowerCase()}.html">${esc(GUIDE_TITLES[g.code] ?? a.city)}</a> <span>${esc(g.sights.slice(0, 2).map((s) => s.name).join(', '))}</span></li>`)
          .join('')}</ul>`,
    )
    .join('\n');
  writeFileSync(
    resolve(outRoot, 'zobacz.html'),
    page({
      title: `Co warto zobaczyć — przewodniki po ${done.length} miastach | Lot Hunter`,
      description: `Krótkie przewodniki po ${done.length} kierunkach lotów z Katowic i Krakowa: najciekawsze miejsca, ile czasu zarezerwować i praktyczne wskazówki.`,
      canonical: `${site}/zobacz.html`,
      depth: 0,
      body: `<h1>Co warto zobaczyć</h1>
<p class="lead">Najciekawsze miejsca w ${done.length} miastach, do których latamy z Katowic i Krakowa — z opisem, czasem zwiedzania i wskazówkami.
<a href="./?zobacz">Wersja z wyszukiwarką i zdjęciami</a>.</p>
<div class="grid">${list}</div>`,
    }),
  );
  urls.push(`${site}/zobacz.html`);
  return urls;
}

const MONTHS_PL = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const FROM_CITY: Record<string, string> = { KTW: 'Katowice', KRK: 'Kraków' };

/**
 * Strony tras: loty/<kod>.html — „Tanie loty z Krakowa i Katowic do X”: najtańszy lot w każdym miesiącu z obu lotnisk,
 * typowa cena, najtańsze terminy i pogoda. Tylko kierunki z lotem bezpośrednim z KTW lub KRK. Plus loty.html (lista).
 */
function writeRoutePages(outRoot: string, site: string, dests: GeoAirport[], data: Dataset, homes: string[], meta: Meta): string[] {
  mkdirSync(resolve(outRoot, 'loty'), { recursive: true });
  mkdirSync(resolve(outRoot, 'en', 'flights'), { recursive: true });
  const urls: string[] = [];
  const index: { a: GeoAirport; min: number }[] = [];
  const indexEn: { a: GeoAirport; min: number; city: string; country: string }[] = [];
  const asof = meta.lastScan ? new Date(meta.lastScan.finishedAt).toLocaleDateString('pl-PL') : 'niedawno';
  for (const a of dests) {
    const per = homes
      .map((h) => ({ h, cal: data.calendars.get(`${h}-${a.code}`), back: data.calendars.get(`${a.code}-${h}`), base: data.baselines.get(`${h}-${a.code}`) }))
      .filter((x) => x.cal && x.cal.size >= 4);
    if (!per.length) continue;
    const months = [...new Set(per.flatMap((x) => [...x.cal!.keys()].map((d) => d.slice(0, 7))))].sort();
    const minIn = (cal: Map<string, { price: number }> | undefined, ym: string) => {
      let m = Infinity;
      for (const [d, f] of cal ?? []) if (d.startsWith(ym) && f.price < m) m = f.price;
      return Number.isFinite(m) ? m : null;
    };
    const all = per.flatMap((x) => [...x.cal!.values()].map((f) => ({ ...f, h: x.h }))).sort((p, q) => p.price - q.price);
    const min = all[0].price;
    index.push({ a, min });
    const cheapestMonth = months
      .map((ym) => ({ ym, v: Math.min(...per.map((x) => minIn(x.cal, ym) ?? Infinity)) }))
      .sort((p, q) => p.v - q.v)[0];
    const clim = CLIMATE[a.code];
    const months12 = monthsFor(a.code, a.lat, a.lon);
    const slug = a.code.toLowerCase();
    const url = `${site}/loty/${slug}.html`;
    const urlEn = `${site}/en/flights/${slug}.html`;
    const alternates = [
      { lang: 'pl', href: url },
      { lang: 'en', href: urlEn },
    ];
    urls.push(url);
    const fromNames = per.map((x) => (x.h === 'KTW' ? 'Katowic' : 'Krakowa')).join(' i ');
    const title = `Tanie loty z ${fromNames} do: ${a.city} — od ${zl(min)} | Lot Hunter`;
    const description = `Loty z ${fromNames} (${a.city}, ${a.country}) od ${zl(min)} w jedną stronę. Najtaniej: ${MONTHS_PL[Number(cheapestMonth.ym.slice(5)) - 1]}. Ceny w każdym miesiącu, typowa cena, pogoda i okazje z hotelem.`;
    const rows = months
      .map((ym) => {
        const m = Number(ym.slice(5)) - 1;
        const cells = per.map((x) => {
          const v = minIn(x.cal, ym);
          return `<td>${v == null ? '—' : `${v === min ? '<b>' : ''}${zl(v)}${v === min ? '</b>' : ''}`}</td>`;
        });
        return `<tr><th>${MONTHS_PL[m]} ${ym.slice(0, 4)}</th>${cells.join('')}<td>${clim ? `${Math.round(clim[m][0])}°C` : '—'}</td></tr>`;
      })
      .join('\n');
    const best = all
      .slice(0, 6)
      .map((f) => `<li>${new Date(`${f.date}T12:00:00Z`).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })} z ${FROM_CITY[f.h] ?? f.h}: <b>${zl(f.price)}</b></li>`)
      .join('');
    const typical = per
      .filter((x) => x.base)
      .map((x) => `z ${x.h === 'KTW' ? 'Katowic' : 'Krakowa'} zwykle ok. ${zl(x.base!)}`)
      .join(', ');
    const guide = GUIDES[ALIASES[a.code] ?? a.code];
    const body = `
<p class="note"><a href="../loty.html">Kierunki</a> › ${esc(a.country)}</p>
<h1>Tanie loty do: ${esc(a.city)} z ${esc(fromNames)}</h1>
<p class="lead">Najtańszy lot w jedną stronę: <b>${zl(min)}</b> (${esc(FROM_CITY[all[0].h] ?? all[0].h)}). Najtaniej zwykle: ${MONTHS_PL[Number(cheapestMonth.ym.slice(5)) - 1]}.${typical ? ` Typowa cena: ${typical}.` : ''} Ceny sprawdzone ${asof}.</p>
<div class="cta">
<a class="btn primary" href="../?cel=${a.code}&amp;rabat=-100&amp;sort=price">Wszystkie terminy i okazje z hotelem</a>
<a class="btn ghost" href="../?planer&amp;cel=${a.code}">Zaplanuj wyjazd</a>
</div>
<h2>Najtańszy lot w każdym miesiącu</h2>
<table class="tbl"><thead><tr><th>miesiąc</th>${per.map((x) => `<th>z ${esc(FROM_CITY[x.h] ?? x.h)}</th>`).join('')}<th>pogoda</th></tr></thead><tbody>
${rows}
</tbody></table>
<h2>Najtańsze terminy</h2>
<ul>${best}</ul>
${months12 ? `<h2>Kiedy jechać</h2>
<p>${esc(bestSummary(months12))}</p>
${monthsTable(months12)}` : ''}
${guide ? `<p>Co zobaczyć na miejscu: ${esc(guide.sights.slice(0, 4).map((x) => x.name).join(', '))}. <a href="../zobacz/${guide.code.toLowerCase()}.html">Przewodnik</a>.</p>` : ''}
<p><a href="../lotnisko/${slug}.html">Jak dojechać z lotniska do centrum</a> · <a href="../en/flights/${slug}.html" hreflang="en">English</a></p>
<p class="note">Ceny za osobę w jedną stronę, bez bagażu rejestrowanego, najtańszy lot dnia (Ryanair i inni). Pogoda: średnia temperatura maksymalna w dzień (Open-Meteo 2020–2024).</p>`;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Kierunki', item: `${site}/loty.html` },
        { '@type': 'ListItem', position: 2, name: a.city, item: url },
      ],
    };
    writeFileSync(resolve(outRoot, 'loty', `${slug}.html`), page({ title, description: description.slice(0, 300), canonical: url, body, depth: 1, jsonLd, alternates }));

    // wersja angielska (dla obcokrajowców mieszkających w Krakowie i na Śląsku)
    urls.push(urlEn);
    const cityE = cityEn(a.city);
    const countryE = regionEn(a.countryCode) ?? a.country;
    const fromE = per.map((x) => (x.h === 'KTW' ? 'Katowice' : 'Krakow')).join(' and ');
    const fromCityE = (h: string) => (h === 'KTW' ? 'Katowice' : h === 'KRK' ? 'Krakow' : h);
    const monthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const plnEur = meta.fx?.de?.rate ? (n: number) => ` (≈ €${Math.round(n / meta.fx!.de!.rate)})` : () => '';
    const rowsEn = months
      .map((ym) => {
        const m = Number(ym.slice(5)) - 1;
        const cells = per.map((x) => {
          const v = minIn(x.cal, ym);
          return `<td>${v == null ? '—' : `${v === min ? '<b>' : ''}${Math.round(v)} PLN${v === min ? '</b>' : ''}`}</td>`;
        });
        return `<tr><th>${monthsEn[m]} ${ym.slice(0, 4)}</th>${cells.join('')}<td>${clim ? `${Math.round(clim[m][0])}°C` : '—'}</td></tr>`;
      })
      .join('\n');
    const bestEn = all
      .slice(0, 6)
      .map((f) => `<li>${new Date(`${f.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })} from ${fromCityE(f.h)}: <b>${Math.round(f.price)} PLN</b>${plnEur(f.price)}</li>`)
      .join('');
    const bodyEn = `
<p class="note"><a href="../../en/flights.html">All destinations</a> › ${esc(countryE)}</p>
<h1>Cheap flights to ${esc(cityE)} from ${esc(fromE)}</h1>
<p class="lead">Cheapest one-way flight: <b>${Math.round(min)} PLN</b>${plnEur(min)} from ${esc(fromCityE(all[0].h))}. Usually cheapest in ${monthsEn[Number(cheapestMonth.ym.slice(5)) - 1]}. Prices checked ${meta.lastScan ? new Date(meta.lastScan.finishedAt).toLocaleDateString('en-GB') : 'recently'}, updated every 2 hours.</p>
<div class="cta">
<a class="btn primary" href="../../?cel=${a.code}&amp;rabat=-100&amp;sort=price">All dates with hotels (site in Polish)</a>
<a class="btn ghost" href="../../loty/${slug}.html" hreflang="pl">Polska wersja</a>
</div>
<h2>Cheapest flight each month</h2>
<table class="tbl"><thead><tr><th>month</th>${per.map((x) => `<th>from ${esc(fromCityE(x.h))}</th>`).join('')}<th>weather</th></tr></thead><tbody>
${rowsEn}
</tbody></table>
<h2>Cheapest dates</h2>
<ul>${bestEn}</ul>
${months12 ? `<h2>When to go</h2>
<p>${esc(bestSummaryEn(months12))}</p>
${monthsTable(months12, true)}` : ''}
<p class="note">One-way prices per person in Polish złoty (PLN), without checked baggage, cheapest flight of the day (Ryanair and others). Weather: average daily maximum (Open-Meteo 2020–2024).</p>`;
    writeFileSync(
      resolve(outRoot, 'en', 'flights', `${slug}.html`),
      page({
        lang: 'en',
        title: `Cheap flights from ${fromE} to ${cityE} — from ${Math.round(min)} PLN | Lot Hunter`,
        description: `Flights from ${fromE} to ${cityE} (${countryE}) from ${Math.round(min)} PLN one way. Cheapest month, prices for every month, cheapest dates and the best time to visit.`,
        canonical: urlEn,
        body: bodyEn,
        depth: 2,
        alternates,
      }),
    );
    indexEn.push({ a, min, city: cityE, country: countryE });
  }
  indexEn.sort((x, y) => x.country.localeCompare(y.country, 'en') || x.city.localeCompare(y.city, 'en'));
  const byCountryEn = new Map<string, typeof indexEn>();
  for (const x of indexEn) byCountryEn.set(x.country, [...(byCountryEn.get(x.country) ?? []), x]);
  writeFileSync(
    resolve(outRoot, 'en', 'flights.html'),
    page({
      lang: 'en',
      title: `Cheap flights from Krakow and Katowice — ${indexEn.length} destinations with prices | Lot Hunter`,
      description: 'All direct flight destinations from Krakow (KRK) and Katowice (KTW) with the lowest one-way price in the coming months.',
      canonical: `${site}/en/flights.html`,
      depth: 1,
      alternates: [
        { lang: 'pl', href: `${site}/loty.html` },
        { lang: 'en', href: `${site}/en/flights.html` },
      ],
      body: `<h1>Cheap flights from Krakow and Katowice</h1>
<p class="lead">${indexEn.length} direct destinations. Lowest one-way price in the coming months (in PLN), updated every 2 hours. The interactive deal finder is in Polish: <a href="../">lot-hunter.xyz</a>.</p>
<div class="grid">${[...byCountryEn.entries()]
        .map(([c, xs]) => `<ul><h2>${esc(c)}</h2>${xs.map(({ a, min, city }) => `<li><a href="flights/${a.code.toLowerCase()}.html">${esc(city)}</a> <span>from ${Math.round(min)} PLN</span></li>`).join('')}</ul>`)
        .join('\n')}</div>`,
    }),
  );
  urls.push(`${site}/en/flights.html`);
  index.sort((x, y) => x.a.country.localeCompare(y.a.country, 'pl') || x.a.city.localeCompare(y.a.city, 'pl'));
  const byCountry = new Map<string, typeof index>();
  for (const x of index) byCountry.set(x.a.country, [...(byCountry.get(x.a.country) ?? []), x]);
  writeFileSync(
    resolve(outRoot, 'loty.html'),
    page({
      title: `Tanie loty z Katowic i Krakowa — ${index.length} kierunków z cenami | Lot Hunter`,
      description: `Wszystkie kierunki lotów bezpośrednich z Katowic i Krakowa z najniższą ceną w najbliższych miesiącach.`,
      canonical: `${site}/loty.html`,
      depth: 0,
      alternates: [
        { lang: 'pl', href: `${site}/loty.html` },
        { lang: 'en', href: `${site}/en/flights.html` },
      ],
      body: `<h1>Kierunki z Katowic i Krakowa</h1>
<p class="lead">${index.length} kierunków lotów bezpośrednich. Przy każdym najniższa cena w jedną stronę w najbliższych miesiącach (sprawdzone ${asof}).</p>
<div class="grid">${[...byCountry.entries()]
        .map(([c, xs]) => `<ul><h2>${esc(c)}</h2>${xs.map(({ a, min }) => `<li><a href="loty/${a.code.toLowerCase()}.html">${esc(a.city)}</a> <span>od ${zl(min)}</span></li>`).join('')}</ul>`)
        .join('\n')}</div>`,
    }),
  );
  urls.push(`${site}/loty.html`);
  return urls;
}
