/**
 * „Co warto zobaczyć”: dokłada do ręcznie napisanych przewodników (shared/sights/*.ts) dane z Wikipedii —
 * położenie, link do artykułu i zdjęcie z Wikimedia Commons (z autorem i licencją). Wynik: shared/sights/wiki.json.
 *
 * Przy okazji sprawdza treść: artykuł musi istnieć, a miejsce leżeć w pobliżu lotniska (do 160 km —
 * przewodniki obejmują też wycieczki jednodniowe). Problemy wypisuje na końcu.
 *
 * Uruchamiany ręcznie po zmianie przewodników: `node scripts/build-sights.mjs [adres albo plik danych strony]`.
 * Wikimedia prosi o opisowy User-Agent i rozsądne tempo — zapytania po 50 tytułów, jedno naraz.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { GUIDES, ALIASES } from '../shared/sights/index.ts';

const OUT = new URL('../shared/sights/wiki.json', import.meta.url);
const SRC = process.argv[2] ?? 'https://lot-hunter.xyz/data/lot-hunter.json';
const UA = 'LotHunterSights/1.0 (https://lot-hunter.xyz)';
const MAX_KM = 160;

const data = /^https?:/.test(SRC)
  ? await (await fetch(SRC, { headers: { 'user-agent': 'Mozilla/5.0 (lot-hunter sights)' } })).json()
  : JSON.parse(readFileSync(SRC, 'utf8'));
const airports = new Map([...data.meta.destinations, ...(data.meta.viaDestinations ?? []), ...data.meta.origins].map((a) => [a.code, a]));

const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

async function api(host, params) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'user-agent': UA } });
    if (r.ok) return r.json();
    if (attempt >= 3 || (r.status !== 429 && r.status < 500)) throw new Error(`${host}: HTTP ${r.status}`);
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
  }
}

// wszystkie potrzebne artykuły: klucz → "lang:Tytuł"
const wanted = new Map();
const issues = [];
for (const g of Object.values(GUIDES)) {
  if (g.wiki) wanted.set(g.code, g.wiki);
  const ids = new Set();
  for (const s of g.sights) {
    if (ids.has(s.id)) issues.push(`${g.code}: powtórzone miejsce ${s.id}`);
    ids.add(s.id);
    if (s.wiki) wanted.set(`${g.code}/${s.id}`, s.wiki);
  }
  if (!airports.has(g.code)) issues.push(`${g.code}: brak lotniska w danych strony`);
}
for (const [alias, code] of Object.entries(ALIASES)) if (!GUIDES[code]) issues.push(`alias ${alias} → ${code}: brak przewodnika`);

// 1) artykuły: współrzędne, zdjęcie strony, adres
const byLang = new Map();
for (const [key, ref] of wanted) {
  // "pl:Tytuł" albo sam tytuł (angielska Wikipedia); link i tak prowadzi do polskiego artykułu, jeśli istnieje
  const m0 = /^([a-z]{2}):(.+)$/.exec(ref);
  const [lang, title] = m0 ? [m0[1], m0[2]] : ['en', ref];
  if (!byLang.has(lang)) byLang.set(lang, new Map());
  const m = byLang.get(lang);
  m.set(title, [...(m.get(title) ?? []), key]);
}

const out = {};
const pageImage = new Map(); // klucz → nazwa pliku
const qids = new Map(); // klucz → element Wikidata (gdy artykuł nie ma współrzędnych)
for (const [lang, titles] of byLang) {
  const list = [...titles.keys()];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const j = await api(`${lang}.wikipedia.org`, {
      action: 'query',
      redirects: '1',
      prop: 'coordinates|pageimages|info|langlinks|pageprops',
      ppprop: 'wikibase_item',
      inprop: 'url',
      lllang: 'pl',
      lllimit: 'max',
      piprop: 'name',
      colimit: 'max',
      titles: chunk.join('|'),
    });
    // tytuł z zapytania → tytuł docelowy (normalizacja, przekierowania)
    const map = new Map(chunk.map((t) => [t, t]));
    for (const n of j.query.normalized ?? []) for (const [k, v] of map) if (v === n.from) map.set(k, n.to);
    for (const rd of j.query.redirects ?? []) for (const [k, v] of map) if (v === rd.from) map.set(k, rd.to);
    const pages = new Map(j.query.pages.map((p) => [p.title, p]));
    for (const [asked, final] of map) {
      const p = pages.get(final);
      for (const key of titles.get(asked)) {
        if (!p || p.missing || p.invalid) {
          issues.push(`${key}: brak artykułu ${lang}:${asked}`);
          continue;
        }
        const pl = lang !== 'pl' ? p.langlinks?.find((l) => l.lang === 'pl')?.title : null;
        const info = { url: pl ? `https://pl.wikipedia.org/wiki/${encodeURIComponent(pl.replace(/ /g, '_'))}` : p.fullurl };
        const c = p.coordinates?.find((x) => x.primary) ?? p.coordinates?.[0];
        if (c) Object.assign(info, { lat: Math.round(c.lat * 1e5) / 1e5, lon: Math.round(c.lon * 1e5) / 1e5 });
        if (p.pageimage) pageImage.set(key, p.pageimage);
        if (!c && p.pageprops?.wikibase_item) qids.set(key, p.pageprops.wikibase_item);
        out[key] = info;
      }
    }
    process.stdout.write('.');
  }
}

// 1b) brakujące współrzędne: najpierw Wikidata (P625), potem OpenStreetMap Nominatim („nazwa, miasto”, 1 zapytanie/s)
{
  const ids = [...new Set(qids.values())];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await api('www.wikidata.org', { action: 'wbgetentities', ids: ids.slice(i, i + 50).join('|'), props: 'claims' });
    for (const [key, q] of qids) {
      const v = j.entities?.[q]?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (v && out[key]) Object.assign(out[key], { lat: Math.round(v.latitude * 1e5) / 1e5, lon: Math.round(v.longitude * 1e5) / 1e5, src: 'wikidata' });
    }
  }
  for (const g of Object.values(GUIDES)) {
    const ap = airports.get(g.code);
    for (const s of g.sights) {
      const key = `${g.code}/${s.id}`;
      if (out[key]?.lat != null || ['wycieczka', 'natura', 'plaza'].includes(s.kind) || !ap) continue;
      const q = `${s.name.replace(/ i .*/, '').replace(/\(.*\)/, '')}, ${ap.city}`;
      const r = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'json', limit: '1', 'accept-language': 'pl' })}`, { headers: { 'user-agent': UA } });
      const hit = r.ok ? (await r.json())[0] : null;
      if (hit && km(ap, { lat: +hit.lat, lon: +hit.lon }) < 60) {
        out[key] = { ...(out[key] ?? {}), lat: Math.round(+hit.lat * 1e5) / 1e5, lon: Math.round(+hit.lon * 1e5) / 1e5 };
      }
      await new Promise((res) => setTimeout(res, 1100));
    }
  }
}

// 2) zdjęcia: tylko pliki z Commons (wolne licencje), z autorem i licencją; miniatura 640 px
const files = [...new Set(pageImage.values())];
const fileInfo = new Map();
for (let i = 0; i < files.length; i += 50) {
  const chunk = files.slice(i, i + 50);
  const j = await api('commons.wikimedia.org', {
    action: 'query',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '640',
    iiextmetadatafilter: 'Artist|LicenseShortName|UsageTerms',
    titles: chunk.map((f) => `File:${f}`).join('|'),
  });
  const norm = new Map((j.query.normalized ?? []).map((n) => [n.to, n.from]));
  for (const p of j.query.pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || p.missing) continue;
    const name = (norm.get(p.title) ?? p.title).replace(/^File:/, '');
    const md = ii.extmetadata ?? {};
    const author = (md.Artist?.value ?? '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    fileInfo.set(name.replace(/ /g, '_'), {
      img: ii.thumburl.replace(/\?.*$/, ''),
      file: ii.descriptionurl,
      author: author || 'nieznany autor',
      license: md.LicenseShortName?.value ?? md.UsageTerms?.value ?? '',
    });
  }
  process.stdout.write('+');
}
for (const [key, f] of pageImage) {
  const fi = fileInfo.get(f.replace(/ /g, '_'));
  // bez plansz, map, herbów i logotypów (artykuły o budynkach często mają plan jako główną ilustrację)
  if (/\.svg$|plan|map|karte|lageplan|grundriss|logo|coat|wappen|herb|flag/i.test(f)) continue;
  if (fi && !/fair use|non-free/i.test(fi.license)) Object.assign(out[key], fi);
}

// 3) kontrola położenia: miejsce w pobliżu lotniska kierunku
for (const g of Object.values(GUIDES)) {
  const ap = airports.get(g.code);
  if (!ap?.lat) continue;
  for (const s of g.sights) {
    const w = out[`${g.code}/${s.id}`];
    if (!s.wiki) continue;
    if (!w) continue;
    if (w.lat == null) {
      if (!['dzielnica', 'natura', 'wycieczka', 'plaza'].includes(s.kind)) issues.push(`${g.code}/${s.id}: artykuł bez współrzędnych`);
      continue;
    }
    const d = km(ap, w);
    if (d > (s.kind === 'wycieczka' ? 300 : MAX_KM)) issues.push(`${g.code}/${s.id}: ${Math.round(d)} km od lotniska — sprawdź artykuł`);
  }
}

// zapis skrócony (mniejszy plik): adres artykułu jako "pl:Tytuł", zdjęcie jako ścieżka na Commons, plik jako nazwa
const short = (x) => {
  const o = {};
  if (x.lat != null) Object.assign(o, { lat: x.lat, lon: x.lon });
  const m = /^https:\/\/(\w+)\.wikipedia\.org\/wiki\/(.+)$/.exec(x.url ?? '');
  if (m) o.u = `${m[1]}:${decodeURIComponent(m[2])}`;
  if (x.img) {
    o.i = x.img.replace(/^https:\/\/(thumb|upload)\.wikimedia\.org\/wikipedia\/commons\//, '');
    o.f = decodeURIComponent((x.file ?? '').replace(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, ''));
    o.a = x.author;
    if (x.license) o.l = x.license;
  }
  return o;
};
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, short(out[k])]));
writeFileSync(OUT, JSON.stringify(sorted, null, 0).replace(/},"/g, '},\n"') + '\n');
const n = Object.values(GUIDES).reduce((s, g) => s + g.sights.length, 0);
const withImg = Object.values(out).filter((x) => x.img).length;
console.log(`\n✔ ${Object.keys(GUIDES).length} przewodników, ${n} miejsc; artykuły: ${Object.keys(out).length}, ze zdjęciem: ${withImg}`);
if (issues.length) console.log(`Do sprawdzenia (${issues.length}):\n  ` + issues.join('\n  '));
