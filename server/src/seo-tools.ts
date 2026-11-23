/**
 * Statyczne strony narzędzi dla wyszukiwarek (odświeżane przy każdym skanie):
 * - odszkodowanie.html i odszkodowanie/<kod>.html — kwota odszkodowania EU261 na trasie z Katowic i Krakowa,
 * - bagaz-podreczny.html — wymiary bagażu podręcznego u linii,
 * - pociag-czy-samolot.html — samolot i pociąg od centrum do centrum,
 * - rekordy.html i rss-rekordy.xml — nowe rekordy cen z data/history.json.
 * Nazwy plików nie mogą być „index.html” (deploy pomija takie pliki).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findDeals, type Dataset, type DealQuery } from '../../shared/engine.ts';
import type { GeoAirport, Meta } from '../../shared/static-data.ts';
import { EU261_COUNTRIES, EU_CARRIERS, flightKm, routeAmount } from '../../shared/eu261.ts';
import { BAGS_ASOF, CARRIER_BAGS, dimsLabel } from '../../shared/cabin-bags.ts';
import { TRAINS, durationLabel } from '../../shared/trains.ts';
import { compareTrip } from '../../shared/train-vs-flight.ts';
import { cheapestTransit, transferOptions } from '../../shared/airport-transfers.ts';
import { allTimeLows, historyDays, recentRecords, weekDrops } from '../../shared/records.ts';
import type { HistoryFile } from '../../shared/route-history.ts';
import { seoPage } from './seo.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const day = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const FROM: Record<string, string> = { KTW: 'Katowice', KRK: 'Kraków' };
const FROM_GEN: Record<string, string> = { KTW: 'Katowic', KRK: 'Krakowa' };
const BAND = ['do 1500 km', '1500–3500 km (albo ponad 1500 km w UE)', 'ponad 3500 km poza UE'];

export function writeToolPages(outRoot: string, data: Dataset, meta: Meta, site: string, homes: string[], today: string): string[] {
  const urls: string[] = [];
  urls.push(...writeClaimPages(outRoot, data, meta, site, homes));
  urls.push(writeBagsPage(outRoot, site));
  urls.push(writeTrainPage(outRoot, data, meta, site, homes, today));
  const r = writeRecords(outRoot, data, site, homes);
  if (r) urls.push(r);
  return urls;
}

function carriersOn(data: Dataset, key: string) {
  const c = new Map<string, number>();
  for (const f of data.calendars.get(key)?.values() ?? []) if (f.carrier) c.set(f.carrier, (c.get(f.carrier) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

function writeClaimPages(outRoot: string, data: Dataset, meta: Meta, site: string, homes: string[]): string[] {
  const ap = new Map<string, GeoAirport>();
  for (const a of [...meta.origins, ...meta.destinations]) ap.set(a.code, a);
  mkdirSync(resolve(outRoot, 'odszkodowanie'), { recursive: true });
  const urls: string[] = [];
  const index: { a: GeoAirport; eur: number }[] = [];
  for (const a of meta.destinations) {
    if (a.lat == null) continue;
    const rows = homes
      .map((h) => {
        const home = ap.get(h);
        if (!home || !(a.from ?? []).includes(h)) return null;
        const km = flightKm(home, a);
        if (km == null) return null;
        const { band, eur } = routeAmount(km, 'pl', a.countryCode);
        return { h, km, band, eur, carriers: [...new Set([...carriersOn(data, `${h}-${a.code}`), ...carriersOn(data, `${a.code}-${h}`)])] };
      })
      .filter((x): x is NonNullable<typeof x> => x != null);
    if (!rows.length) continue;
    const eur = Math.max(...rows.map((r) => r.eur));
    index.push({ a, eur });
    const backEU = EU261_COUNTRIES.has(a.countryCode);
    const carriers = [...new Set(rows.flatMap((r) => r.carriers))];
    const nonEU = carriers.filter((c) => !EU_CARRIERS.includes(c));
    const back = backEU
      ? `Lot powrotny (${esc(a.city)} → Polska) też podlega rozporządzeniu, bo startuje w ${a.countryCode === 'ch' || a.countryCode === 'no' || a.countryCode === 'is' ? 'kraju stosującym przepisy UE' : 'UE'}.`
      : a.countryCode === 'gb'
        ? 'Lot powrotny z Wielkiej Brytanii obejmują brytyjskie przepisy UK261 — te same zasady, kwoty 220 / 350 / 520 £.'
        : `Lot powrotny (${esc(a.city)} → Polska, spoza UE) podlega rozporządzeniu tylko wtedy, gdy wykonuje go przewoźnik unijny${carriers.length ? ` — na tej trasie: ${esc(carriers.filter((c) => EU_CARRIERS.includes(c)).join(', ') || 'brak w naszych danych')}` : ''}.`;
    const slug = a.code.toLowerCase();
    const url = `${site}/odszkodowanie/${slug}.html`;
    urls.push(url);
    const title = `Opóźniony lot ${rows.map((r) => FROM[r.h]).join(' / ')} – ${a.city}: odszkodowanie ${eur} € | Lot Hunter`;
    const description = `Odwołany lub opóźniony o ponad 3 godziny lot ${rows.map((r) => FROM[r.h]).join(' / ')} – ${a.city}? Należy się ${eur} € na osobę (${rows[0].km} km). Kalkulator i gotowy wniosek do przewoźnika.`;
    const body = `<p class="note"><a href="../odszkodowanie.html">Odszkodowanie za lot</a> › ${esc(a.country)}</p>
<h1>Odszkodowanie za opóźniony lub odwołany lot: ${esc(a.city)}</h1>
<p class="lead">Lot na trasie ${rows.map((r) => `${FROM[r.h]} – ${esc(a.city)}`).join(' albo ')} (${esc(a.country)}) opóźniony w miejscu docelowym o co najmniej 3 godziny, odwołany krócej niż 14 dni przed wylotem albo z nadkompletem: należy się <b>${eur} €</b> na osobę — chyba że przyczyną były nadzwyczajne okoliczności (pogoda, strajk kontrolerów).</p>
<table class="tbl"><thead><tr><th>trasa</th><th>odległość</th><th>przedział</th><th>odszkodowanie</th><th>przewoźnicy</th></tr></thead><tbody>${rows
      .map(
        (r) =>
          `<tr><th>${FROM[r.h]} (${r.h}) – ${esc(a.city)} (${a.code})</th><td>${r.km.toLocaleString('pl-PL')} km</td><td>${BAND[r.band]}</td><td><b>${r.eur} €</b></td><td>${esc(r.carriers.join(', ') || '—')}</td></tr>`,
      )
      .join('')}</tbody></table>
<p>${back}</p>
${nonEU.length ? `<p class="note">Przewoźnicy spoza UE na tej trasie: ${esc(nonEU.join(', '))} — lot z Polski i tak podlega przepisom, powrót tylko według przepisów kraju wylotu.</p>` : ''}
<div class="cta"><a class="btn primary" href="../?odszkodowanie=${rows[0].h}-${a.code}">Oblicz dokładnie i przygotuj wniosek</a><a class="btn ghost" href="../loty/${slug}.html">Tanie loty: ${esc(a.city)}</a></div>
<h2>Kiedy kwota jest niższa</h2>
<ul><li>Przy odwołaniu z lotem zastępczym, który dotarł najwyżej ${rows[0].band === 0 ? '2' : rows[0].band === 1 ? '3' : '4'} h po planowanym czasie, przewoźnik może obniżyć odszkodowanie o połowę.</li>
<li>Odwołanie ogłoszone co najmniej 14 dni przed wylotem — bez odszkodowania (zostaje zwrot pieniędzy albo inny lot).</li>
<li>Przy opóźnieniu wylotu od ${rows[0].band === 0 ? '2' : rows[0].band === 1 ? '3' : '4'} h przewoźnik musi zapewnić posiłki, a przy przesunięciu na następny dzień — hotel.</li></ul>
<p class="note">Odległość po ortodromie między lotniskami, tak jak liczą sądy. Orientacyjnie, na podstawie rozporządzenia (WE) nr 261/2004 i wyroków TSUE; to nie jest porada prawna.</p>`;
    writeFileSync(resolve(outRoot, 'odszkodowanie', `${slug}.html`), seoPage({ title, description: description.slice(0, 300), canonical: url, body, depth: 1 }));
  }
  index.sort((x, y) => x.a.country.localeCompare(y.a.country, 'pl') || x.a.city.localeCompare(y.a.city, 'pl'));
  const byCountry = new Map<string, typeof index>();
  for (const x of index) byCountry.set(x.a.country, [...(byCountry.get(x.a.country) ?? []), x]);
  const faq = [
    ['Ile wynosi odszkodowanie za opóźniony lot?', '250 € na trasach do 1500 km, 400 € na trasach 1500–3500 km i na wszystkich lotach w UE dłuższych niż 1500 km, 600 € na trasach ponad 3500 km poza UE. Liczy się opóźnienie w miejscu docelowym — od 3 godzin.'],
    ['Czy Ryanair i Wizz Air płacą odszkodowania?', 'Tak, to przewoźnicy unijni, więc obowiązuje ich rozporządzenie 261/2004 na wszystkich lotach z UE i do UE. Wniosek składa się przez formularz na ich stronie.'],
    ['Kiedy odszkodowanie się nie należy?', 'Gdy przyczyną były nadzwyczajne okoliczności: zła pogoda, strajk kontroli ruchu lotniczego, zamknięcie lotniska, zagrożenie bezpieczeństwa. Usterka techniczna i strajk pracowników linii nie zwalniają z wypłaty.'],
    ['Ile mam czasu na złożenie wniosku?', 'W polskich sądach przyjmuje się zwykle rok od dnia lotu. Najlepiej złożyć wniosek od razu po powrocie.'],
  ];
  const url = `${site}/odszkodowanie.html`;
  writeFileSync(
    resolve(outRoot, 'odszkodowanie.html'),
    seoPage({
      title: 'Odszkodowanie za opóźniony lub odwołany lot z Katowic i Krakowa — 250, 400, 600 € | Lot Hunter',
      description: 'Ile odszkodowania należy się za opóźniony (od 3 h), odwołany lot lub nadkomplet z Katowic i Krakowa: kwoty dla każdego kierunku, kalkulator i gotowy wniosek do Ryanaira, Wizz Aira i innych linii.',
      canonical: url,
      depth: 0,
      jsonLd: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
      body: `<h1>Odszkodowanie za opóźniony lub odwołany lot</h1>
<p class="lead">Rozporządzenie (WE) nr 261/2004: przy opóźnieniu od 3 godzin w miejscu docelowym, odwołaniu lotu krócej niż 14 dni przed wylotem albo odmowie wejścia na pokład przewoźnik płaci odszkodowanie — bez względu na cenę biletu.</p>
<table class="tbl"><thead><tr><th>odległość</th><th>odszkodowanie</th><th>przykłady z Katowic i Krakowa</th></tr></thead><tbody>
<tr><th>do 1500 km</th><td><b>250 €</b></td><td>Londyn, Paryż, Mediolan, Rzym, Oslo</td></tr>
<tr><th>1500–3500 km albo ponad 1500 km w UE</th><td><b>400 €</b></td><td>Barcelona, Malaga, Ateny, Teneryfa, Tel Awiw</td></tr>
<tr><th>ponad 3500 km poza UE</th><td><b>600 €</b></td><td>Dubaj, Agadir (z przesiadką)</td></tr>
</tbody></table>
<div class="cta"><a class="btn primary" href="./?odszkodowanie">Kalkulator i gotowy wniosek</a></div>
${faq.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join('\n')}
<h2>Kwoty dla kierunków z Katowic i Krakowa</h2>
<div class="grid">${[...byCountry.entries()]
        .map(([c, xs]) => `<ul><h2>${esc(c)}</h2>${xs.map(({ a, eur }) => `<li><a href="odszkodowanie/${a.code.toLowerCase()}.html">${esc(a.city)}</a> <span>${eur} €</span></li>`).join('')}</ul>`)
        .join('\n')}</div>
<p class="note">Orientacyjnie, na podstawie rozporządzenia i wyroków TSUE (Sturgeon, Nelson, Folkerts); to nie jest porada prawna.</p>`,
    }),
  );
  urls.push(url);
  return urls;
}

function writeBagsPage(outRoot: string, site: string): string {
  const url = `${site}/bagaz-podreczny.html`;
  const faq = [
    ['Jaki bagaż podręczny jest darmowy w Ryanair?', `Mała torba ${dimsLabel(CARRIER_BAGS[0].free.dims)} cm pod fotel. Walizka ${dimsLabel(CARRIER_BAGS[0].cabin!.dims)} cm do 10 kg tylko z Priority.`],
    ['Jaki bagaż podręczny jest darmowy w Wizz Air?', `Torba ${dimsLabel(CARRIER_BAGS[1].free.dims)} cm do 10 kg pod fotel. Walizka ${dimsLabel(CARRIER_BAGS[1].cabin!.dims)} cm do 10 kg z WIZZ Priority.`],
  ];
  writeFileSync(
    resolve(outRoot, 'bagaz-podreczny.html'),
    seoPage({
      title: `Wymiary bagażu podręcznego ${BAGS_ASOF.split(' ')[1]}: Ryanair, Wizz Air, LOT, easyJet i inne | Lot Hunter`,
      description: 'Darmowy bagaż pod fotel i walizka kabinowa: wymiary i waga u Ryanaira (40×30×20), Wizz Aira, LOT-u, easyJeta, Lufthansy i innych linii z Katowic i Krakowa. Sprawdź, czy Twoja torba się zmieści.',
      canonical: url,
      depth: 0,
      jsonLd: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
      body: `<h1>Wymiary bagażu podręcznego u linii lotniczych</h1>
<p class="lead">Co zabierzesz za darmo pod fotel, a za co trzeba dopłacić — linie latające z Katowic i Krakowa (stan ${BAGS_ASOF}).</p>
<div class="cta"><a class="btn primary" href="./?bagaz">Sprawdź swoją torbę</a></div>
<table class="tbl"><thead><tr><th>linia</th><th>za darmo pod fotel</th><th>walizka kabinowa</th></tr></thead><tbody>${CARRIER_BAGS.map(
        (c) =>
          `<tr><th>${esc(c.name)}</th><td>${dimsLabel(c.free.dims)} cm${c.free.kg ? `, ${c.free.kg} kg` : ''}<br><span class="note">${esc(c.free.when)}</span></td><td>${
            c.cabin ? `${dimsLabel(c.cabin.dims)} cm${c.cabin.kg ? `, ${c.cabin.kg} kg` : ''}<br><span class="note">${esc(c.cabin.when)}</span>` : '—'
          }</td></tr>`,
      ).join('')}</tbody></table>
${faq.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join('\n')}
<p class="note">Wymiary z kółkami i rączkami. Linie zmieniają zasady i taryfy — przed lotem sprawdź warunki biletu u przewoźnika.</p>`,
    }),
  );
  return url;
}

function writeTrainPage(outRoot: string, data: Dataset, meta: Meta, site: string, homes: string[], today: string): string {
  const url = `${site}/pociag-czy-samolot.html`;
  const ap = new Map<string, GeoAirport>();
  for (const a of [...meta.origins, ...meta.destinations, ...(meta.viaDestinations ?? [])]) ap.set(a.code, a);
  const rows: string[] = [];
  const seen = new Set<string>();
  for (const [code, train] of Object.entries(TRAINS)) {
    const a = ap.get(code);
    if (!a || seen.has(train.station)) continue;
    seen.add(train.station);
    for (const h of homes) {
      const home = ap.get(h);
      const km = home ? flightKm(home, a) : null;
      if (!home || km == null || (h !== 'KRK' && h !== 'KTW') || !data.calendars.has(`${h}-${code}`)) continue;
      const q: DealQuery = { origins: [h], dest: code, tripType: 'return', minNights: 2, maxNights: 7, mixAirports: false, minDiscount: -1, perRoute: 1, sort: 'price', limit: 1 };
      const deal = findDeals(data, q, today).deals[0] ?? null;
      const t = cheapestTransit(transferOptions(code, a, meta.fx));
      const cmp = compareTrip({ origin: h, km, train, flightReturn: deal?.price ?? null, transfer: t ? [t.minutes, t.pln != null ? Math.round(t.pln) : null] : null });
      if (!cmp) continue;
      rows.push(
        `<tr><th>${FROM[h]} – ${esc(a.city)}</th><td>${durationLabel(cmp.flight.minutes)}<br><span class="note">${cmp.flight.cost != null ? `od ${zl(cmp.flight.cost)}` : 'brak lotów'}</span></td><td>${durationLabel(cmp.train.minutes)}<br><span class="note">od ${zl(cmp.train.cost!)}</span></td><td>${esc(cmp.verdict)}</td></tr>`,
      );
    }
  }
  writeFileSync(
    resolve(outRoot, 'pociag-czy-samolot.html'),
    seoPage({
      title: 'Pociąg czy samolot z Krakowa i Katowic? Wiedeń, Praga, Budapeszt, Gdańsk, Berlin | Lot Hunter',
      description: 'Porównanie samolotu i pociągu od centrum do centrum z Krakowa i Katowic: czas całej podróży z dojazdem na lotnisko, koszt tam i z powrotem i emisja CO₂.',
      canonical: url,
      depth: 0,
      body: `<h1>Pociąg czy samolot?</h1>
<p class="lead">Czas od centrum do centrum (z dojazdem na lotnisko, 90 minutami przed odlotem i dojazdem do miasta) i koszt tam i z powrotem na osobę — z aktualnymi cenami lotów.</p>
<table class="tbl"><thead><tr><th>trasa</th><th>samolot</th><th>pociąg</th><th>werdykt</th></tr></thead><tbody>${rows.join('')}</tbody></table>
<div class="cta"><a class="btn primary" href="./?pociag">Wersja interaktywna z rozbiciem czasu</a></div>
<p class="note">Pociąg: najszybsze połączenia i ceny „od” przy zakupie z wyprzedzeniem. Lot: najtańszy wyjazd na 2–7 nocy w najbliższym półroczu, bez bagażu rejestrowanego.</p>`,
    }),
  );
  return url;
}

function writeRecords(outRoot: string, data: Dataset, site: string, homes: string[]): string | null {
  const file = resolve(outRoot, 'data', 'history.json');
  if (!existsSync(file)) return null;
  const h = JSON.parse(readFileSync(file, 'utf8')) as HistoryFile;
  const name = (code: string) => data.airports.get(code)?.city ?? code;
  const label = (key: string) => {
    const [o, d] = key.split('-');
    return homes.includes(o) ? `${name(d)} z ${FROM_GEN[o] ?? o}` : `${name(o)} → ${FROM[d] ?? d} (powrót)`;
  };
  const home = (k: string) => homes.includes(k.slice(0, 3)) || homes.includes(k.slice(4, 7));
  const recs = recentRecords(h).filter((r) => home(r.key));
  const drops = weekDrops(h, 40).filter((r) => home(r.key)).slice(0, 15);
  const lows = allTimeLows(h, homes, 20);
  const days = historyDays(h);
  const dest = (key: string) => (homes.includes(key.slice(0, 3)) ? key.slice(4, 7) : key.slice(0, 3));
  const link = (key: string) => `./?cel=${dest(key)}&amp;rabat=-100&amp;sort=price`;
  const url = `${site}/rekordy.html`;
  writeFileSync(
    resolve(outRoot, 'rekordy.html'),
    seoPage({
      title: `Rekordy cen lotów z Katowic i Krakowa — najtaniej od ${days} dni | Lot Hunter`,
      description: `Trasy z Katowic i Krakowa, na których najtańszy lot jest najniższy od początku naszych pomiarów: ${recs
        .slice(0, 5)
        .map((r) => `${label(r.key)} ${zl(r.price)}`)
        .join(', ')}.`,
      canonical: url,
      depth: 0,
      body: `<h1>Rekordy cen</h1>
<p class="lead">Nowe najniższe ceny tras w ostatnim tygodniu (od początku pomiarów: ${days} dni), największe spadki i najtańsze loty w historii. Ceny w jedną stronę. <a href="rss-rekordy.xml">Kanał RSS</a>.</p>
<h2>Nowe rekordy</h2>
${
  recs.length
    ? `<table class="tbl"><thead><tr><th>trasa</th><th>rekord</th><th>wcześniej najmniej</th><th>dzień</th></tr></thead><tbody>${recs
        .slice(0, 40)
        .map((r) => `<tr><th><a href="${link(r.key)}">${esc(label(r.key))}</a></th><td><b>${zl(r.price)}</b></td><td>${zl(r.prevMin)}</td><td>${day(r.day)}</td></tr>`)
        .join('')}</tbody></table>`
    : '<p class="note">W tym tygodniu żadna trasa nie pobiła rekordu.</p>'
}
<h2>Największe spadki w tydzień</h2>
${
  drops.length
    ? `<table class="tbl"><tbody>${drops.map((d) => `<tr><th><a href="${link(d.key)}">${esc(label(d.key))}</a></th><td>${zl(d.before)} → <b>${zl(d.now)}</b></td><td class="g">−${Math.round(-d.change * 100)}%</td></tr>`).join('')}</tbody></table>`
    : '<p class="note">Brak spadków o co najmniej 10%.</p>'
}
<h2>Najniższe ceny w historii</h2>
<table class="tbl"><tbody>${lows.map((l) => `<tr><th><a href="${link(l.key)}">${esc(label(l.key))}</a></th><td><b>${zl(l.price)}</b></td><td>${day(l.day)}</td><td>${l.now != null ? `dziś ${zl(l.now)}` : '—'}</td></tr>`).join('')}</tbody></table>
<div class="cta"><a class="btn primary" href="./?rekordy">Rekordy z wykresami</a></div>`,
    }),
  );
  // RSS: każdy rekord to osobna pozycja (trasa + cena + dzień)
  const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const items = recs
    .slice(0, 40)
    .map(
      (r) => `<item>
<title>${xmlEsc(`Rekord: ${label(r.key)} ${zl(r.price)} (wcześniej najmniej ${zl(r.prevMin)})`)}</title>
<link>${xmlEsc(`${site}/?cel=${dest(r.key)}&rabat=-100&sort=price`)}</link>
<guid isPermaLink="false">${r.key}:${r.price}:${r.day}</guid>
<pubDate>${new Date(`${r.day}T08:00:00Z`).toUTCString()}</pubDate>
<description>${xmlEsc(`Najtańszy lot w jedną stronę na trasie ${label(r.key)} kosztuje ${zl(r.price)} — najmniej od ${r.span} dni naszych pomiarów.`)}</description>
</item>`,
    )
    .join('\n');
  writeFileSync(
    resolve(outRoot, 'rss-rekordy.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Lot Hunter — rekordy cen</title>
<link>${site}/rekordy.html</link>
<atom:link href="${site}/rss-rekordy.xml" rel="self" type="application/rss+xml"/>
<description>Trasy z Katowic i Krakowa, na których cena spadła najniżej od początku pomiarów.</description>
<language>pl</language>
${items}
</channel>
</rss>
`,
  );
  return url;
}
