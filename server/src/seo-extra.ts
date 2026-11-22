/**
 * Strony zbiorcze dla wyszukiwarek, odświeżane przy każdym skanie:
 * - tanie-loty/<miesiąc>-<rok>.html — najtańsze wyjazdy w kolejnych miesiącach,
 * - tanie-loty/<kategoria>.html — ciepłe kraje, weekendy, do 300 zł, jednodniowe wypady, z Katowic, z Krakowa,
 * - tanie-loty.html — spis,
 * - odloty/<ktw|krk>.html — loty z lotniska w najbliższych 7 dniach (kierunki, godziny, ceny).
 * Nazwy plików nie mogą być „index.html” (deploy pomija takie pliki).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findDeals, type Dataset, type Deal, type DealQuery } from '../../shared/engine.ts';
import type { Meta } from '../../shared/static-data.ts';
import { addDays } from '../../shared/dates.ts';
import { dayTrips } from '../../shared/daytrips.ts';
import { shareSlug } from '../../shared/share.ts';
import { seoPage } from './seo.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MONTH = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MONTH_IN = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MONTH_SLUG = ['styczen', 'luty', 'marzec', 'kwiecien', 'maj', 'czerwiec', 'lipiec', 'sierpien', 'wrzesien', 'pazdziernik', 'listopad', 'grudzien'];
const DOW = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
const day = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const dow = (d: string) => DOW[new Date(`${d}T12:00:00Z`).getUTCDay()];
const FROM: Record<string, string> = { KTW: 'Katowice', KRK: 'Kraków' };
const FROM_GEN: Record<string, string> = { KTW: 'Katowic', KRK: 'Krakowa' };

function dealTable(deals: Deal[], shared: Set<string>, up: string, opts: { hotel?: boolean } = {}) {
  if (!deals.length) return '<p class="note">W tej chwili brak wyjazdów spełniających warunki — zajrzyj po kolejnym skanie cen.</p>';
  return `<table class="tbl"><thead><tr><th>kierunek</th><th>termin</th><th>skąd</th><th>loty tam i z powrotem</th>${opts.hotel ? '<th>z noclegiem</th>' : ''}<th>pogoda</th></tr></thead><tbody>${deals
    .map((d) => {
      const slug = shareSlug(d.id);
      const href = shared.has(slug) ? `${up}o/${slug}.html` : `${up}?okazja=${encodeURIComponent(d.id)}`;
      return `<tr><th><a href="${href}">${esc(d.destination.city)}</a> <span class="note">${esc(d.destination.country)}</span></th><td>${dow(d.outbound.date)} ${day(d.outbound.date)}${
        d.inbound ? ` – ${dow(d.inbound.date)} ${day(d.inbound.date)}` : ''
      }</td><td>${FROM[d.origin.code] ?? d.origin.code}</td><td><b>${zl(d.price)}</b>${d.discount >= 0.15 ? ` <span class="g">−${Math.round(d.discount * 100)}%</span>` : ''}</td>${
        opts.hotel ? `<td>${d.hotel ? `${d.hotel.exact ? '' : 'ok. '}${zl(d.hotel.perPerson)}` : '—'}</td>` : ''
      }<td>${d.weather ? `${Math.round(d.weather.tmax)}°C` : '—'}</td></tr>`;
    })
    .join('')}</tbody></table>`;
}

interface Collection {
  slug: string;
  title: string;
  h1: string;
  lead: string;
  description: string;
  body: string;
}

export function writeCollectionPages(outRoot: string, data: Dataset, meta: Meta, siteUrl: string, homes: string[], today: string): string[] {
  const site = siteUrl.replace(/\/$/, '');
  const shared = new Set(meta.shared ?? []);
  const checked = meta.lastScan ? new Date(meta.lastScan.finishedAt).toLocaleDateString('pl-PL') : 'niedawno';
  const base: DealQuery = { origins: homes, tripType: 'return', minNights: 2, maxNights: 7, mixAirports: true, minDiscount: -1, perRoute: 1, sort: 'price', limit: 30 };
  const q = (o: Partial<DealQuery>) => findDeals(data, { ...base, ...o }, today).deals;
  const cols: Collection[] = [];

  // miesiące: od bieżącego (jeśli zostało ≥ 10 dni) przez kolejne 6
  const horizon = addDays(today, meta.horizonDays ?? 180);
  for (let i = 0; i < 7; i++) {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7)) - 1 + i;
    const d = new Date(Date.UTC(y, m, 1));
    const ym = d.toISOString().slice(0, 7);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    const from = i === 0 ? addDays(today, 1) : `${ym}-01`;
    if (from > horizon || (i === 0 && last < addDays(today, 10))) continue;
    const mi = d.getUTCMonth();
    const yr = d.getUTCFullYear();
    const deals = q({ dateFrom: from, dateTo: last });
    const warm = deals.filter((x) => (x.weather?.tmax ?? 0) >= 20).slice(0, 3);
    cols.push({
      slug: `${MONTH_SLUG[mi]}-${yr}`,
      title: `Tanie loty w ${MONTH_IN[mi]} ${yr} z Katowic i Krakowa${deals[0] ? ` — od ${zl(deals[0].price)} tam i z powrotem` : ''} | Lot Hunter`,
      h1: `Tanie loty w ${MONTH_IN[mi]} ${yr}`,
      lead: `Najtańsze wyjazdy na 2–7 nocy z wylotem w ${MONTH_IN[mi]} ${yr} z Katowic (KTW) i Krakowa (KRK), po jednym terminie na kierunek.${
        warm.length ? ` Ciepło (od 20°C) będzie m.in. w: ${warm.map((x) => esc(x.destination.city)).join(', ')}.` : ''
      }`,
      description: `Tanie loty w ${MONTH_IN[mi]} ${yr} z Katowic i Krakowa: ${deals
        .slice(0, 6)
        .map((x) => `${x.destination.city} ${zl(x.price)}`)
        .join(', ')}. Ceny tam i z powrotem, aktualizowane co 2 godziny.`,
      body: dealTable(deals, shared, '../', { hotel: true }) + `<div class="cta"><a class="btn primary" href="../?m=${ym}&amp;rabat=-100&amp;sort=price">Wszystkie loty w ${MONTH_IN[mi]}</a><a class="btn ghost" href="../?urlop">Planer urlopu</a></div>`,
    });
  }

  const warm = q({ minTemp: 22, dateTo: horizon, limit: 30 });
  cols.push({
    slug: 'cieple-kraje',
    title: `Tanie loty do ciepłych krajów z Katowic i Krakowa${warm[0] ? ` — od ${zl(warm[0].price)}` : ''} | Lot Hunter`,
    h1: 'Tanie loty do ciepłych krajów',
    lead: 'Wyjazdy do miejsc, gdzie w terminie wyjazdu jest zwykle co najmniej 22°C w dzień (normy klimatyczne z wielu lat), najtańsze na górze.',
    description: `Gdzie polecieć, żeby było ciepło: ${warm
      .slice(0, 6)
      .map((x) => `${x.destination.city} ${zl(x.price)}`)
      .join(', ')}. Loty z Katowic i Krakowa tam i z powrotem.`,
    body: dealTable(warm, shared, '../', { hotel: true }) + `<div class="cta"><a class="btn primary" href="../?temp=25&amp;rabat=-100&amp;sort=price">Szukaj ciepłych kierunków</a><a class="btn ghost" href="../?dokad">Dokąd polecieć? Quiz</a></div>`,
  });

  const weekend = q({ weekendOnly: true, minNights: 1, maxNights: 3, limit: 30 });
  cols.push({
    slug: 'weekend',
    title: `Tanie loty na weekend z Katowic i Krakowa${weekend[0] ? ` — od ${zl(weekend[0].price)}` : ''} | Lot Hunter`,
    h1: 'Tanie loty na weekend',
    lead: 'Wyjazdy z wylotem w czwartek, piątek lub sobotę i powrotem w niedzielę lub poniedziałek — najtańsze terminy w najbliższych miesiącach.',
    description: `Weekend za granicą: ${weekend
      .slice(0, 6)
      .map((x) => `${x.destination.city} ${zl(x.price)}`)
      .join(', ')}. Loty z Katowic i Krakowa tam i z powrotem.`,
    body: dealTable(weekend, shared, '../', { hotel: true }) + `<div class="cta"><a class="btn primary" href="../?widok=weekendy">Kalendarz weekendów</a></div>`,
  });

  const cheap = q({ maxPrice: 300, minNights: 1, maxNights: 10, limit: 40 });
  cols.push({
    slug: 'do-300-zl',
    title: `Loty do 300 zł tam i z powrotem z Katowic i Krakowa (${cheap.length} kierunków) | Lot Hunter`,
    h1: 'Loty do 300 zł tam i z powrotem',
    lead: 'Kierunki, do których polecisz i wrócisz za najwyżej 300 zł (bilety lotnicze na osobę, bez bagażu rejestrowanego).',
    description: `Tanie loty do 300 zł w obie strony: ${cheap
      .slice(0, 8)
      .map((x) => `${x.destination.city} ${zl(x.price)}`)
      .join(', ')}.`,
    body: dealTable(cheap, shared, '../'),
  });

  const trips = dayTrips(data.calendars, data.airports, { origins: homes, mixAirports: true, from: addDays(today, 1), to: horizon, minHours: 5, weekendOnly: false }, () => null, 1);
  cols.push({
    slug: 'jednodniowe',
    title: `Jednodniowe wypady samolotem z Katowic i Krakowa${trips[0] ? ` — od ${zl(trips[0].price)}` : ''} | Lot Hunter`,
    h1: 'Jednodniowe wypady samolotem',
    lead: 'Wylot rano, powrót wieczorem tego samego dnia: bez hotelu, z samym plecakiem. Co najmniej 5 godzin w mieście (od godziny po przylocie do 1,5 h przed odlotem).',
    description: `Wypad na jeden dzień: ${trips
      .slice(0, 6)
      .map((t) => `${data.airports.get(t.dest)?.city ?? t.dest} ${zl(t.price)}`)
      .join(', ')}. Loty z Katowic i Krakowa z powrotem tego samego dnia.`,
    body: trips.length
      ? `<table class="tbl"><thead><tr><th>kierunek</th><th>dzień</th><th>wylot</th><th>powrót</th><th>w mieście</th><th>loty</th></tr></thead><tbody>${trips
          .slice(0, 40)
          .map((t) => {
            const a = data.airports.get(t.dest);
            return `<tr><th>${esc(a?.city ?? t.dest)} <span class="note">${esc(a?.country ?? '')}</span></th><td>${dow(t.date)} ${day(t.date)}</td><td>${FROM[t.out.from] ?? t.out.from} ${t.out.depTime.slice(11)}</td><td>${t.back.depTime.slice(11)} → ${FROM[t.back.to] ?? t.back.to}</td><td>${String(t.hours).replace('.', ',')} h</td><td><b>${zl(t.price)}</b></td></tr>`;
          })
          .join('')}</tbody></table>`
      : '<p class="note">W tej chwili brak takich połączeń.</p>',
  });
  // dopisujemy link do wyszukiwarki pod tabelą
  cols[cols.length - 1].body += `<div class="cta"><a class="btn primary" href="../?wycieczki=dzien">Szukaj jednodniowych wypadów</a></div>`;

  for (const o of homes) {
    const deals = findDeals(data, { ...base, origins: [o], mixAirports: false, minDiscount: 0.2, sort: 'score', limit: 30 }, today).deals;
    cols.push({
      slug: `z-${o === 'KTW' ? 'katowic' : 'krakowa'}`,
      title: `Tanie loty z ${FROM_GEN[o]} (${o}) — najlepsze okazje${deals[0] ? ` od ${zl(Math.min(...deals.map((d) => d.price)))}` : ''} | Lot Hunter`,
      h1: `Tanie loty z ${FROM_GEN[o]}`,
      lead: `Najlepsze okazje z lotniska ${FROM[o]} (${o}): wyjazdy na 2–7 nocy co najmniej 20% taniej niż zwykle na danej trasie.`,
      description: `Okazje lotnicze z ${FROM_GEN[o]}: ${deals
        .slice(0, 6)
        .map((x) => `${x.destination.city} ${zl(x.price)}`)
        .join(', ')}. Ceny tam i z powrotem, aktualizowane co 2 godziny.`,
      body: dealTable(deals, shared, '../', { hotel: true }) + `<div class="cta"><a class="btn primary" href="../?z=${o}">Okazje z ${FROM_GEN[o]}</a><a class="btn ghost" href="../odloty/${o.toLowerCase()}.html">Loty z ${FROM_GEN[o]} w tym tygodniu</a></div>`,
    });
  }

  mkdirSync(resolve(outRoot, 'tanie-loty'), { recursive: true });
  const urls: string[] = [];
  for (const c of cols) {
    const url = `${site}/tanie-loty/${c.slug}.html`;
    urls.push(url);
    const body = `<p class="note"><a href="../tanie-loty.html">Tanie loty</a> › ${esc(c.h1)}</p>
<h1>${esc(c.h1)}</h1>
<p class="lead">${c.lead}</p>
${c.body}
<p class="note">Ceny na osobę, bez bagażu rejestrowanego, sprawdzone ${checked}; zmieniają się — przed zakupem sprawdź je u przewoźnika. Pogoda: średnia temperatura maksymalna w miesiącu wyjazdu.</p>`;
    writeFileSync(resolve(outRoot, 'tanie-loty', `${c.slug}.html`), seoPage({ title: c.title, description: c.description.slice(0, 300), canonical: url, body, depth: 1 }));
  }
  writeFileSync(
    resolve(outRoot, 'tanie-loty.html'),
    seoPage({
      title: 'Tanie loty z Katowic i Krakowa — według miesięcy, ciepłe kraje, weekendy | Lot Hunter',
      description: 'Zestawienia tanich lotów z Katowic i Krakowa: według miesięcy, do ciepłych krajów, na weekend, do 300 zł i na jeden dzień. Aktualizowane co 2 godziny.',
      canonical: `${site}/tanie-loty.html`,
      depth: 0,
      body: `<h1>Tanie loty z Katowic i Krakowa</h1>
<p class="lead">Zestawienia odświeżane przy każdym sprawdzeniu cen (co 2 godziny).</p>
<div class="grid"><ul><h2>Według miesięcy</h2>${cols
        .filter((c) => /-\d{4}$/.test(c.slug))
        .map((c) => `<li><a href="tanie-loty/${c.slug}.html">${esc(c.h1.replace('Tanie loty w ', ''))}</a></li>`)
        .join('')}</ul><ul><h2>Zestawienia</h2>${cols
        .filter((c) => !/-\d{4}$/.test(c.slug))
        .map((c) => `<li><a href="tanie-loty/${c.slug}.html">${esc(c.h1)}</a></li>`)
        .join('')}</ul><ul><h2>Odloty w tym tygodniu</h2>${homes.map((o) => `<li><a href="odloty/${o.toLowerCase()}.html">z ${FROM_GEN[o]} (${o})</a></li>`).join('')}</ul></div>`,
    }),
  );
  urls.push(`${site}/tanie-loty.html`);
  urls.push(...writeDepartures(outRoot, data, site, homes, today, checked));
  writeWidget(outRoot, data, meta, site, homes, today, shared);
  urls.push(`${site}/widzet.html`);
  return urls;
}

/** Dane widżetu (data/widget.json) i strona z kodem do wklejenia (widzet.html). */
function writeWidget(outRoot: string, data: Dataset, meta: Meta, site: string, homes: string[], today: string, shared: Set<string>) {
  const base: DealQuery = { origins: homes, tripType: 'return', minNights: 2, maxNights: 7, mixAirports: true, minDiscount: 0.25, perRoute: 1, sort: 'score', limit: 10 };
  const pack = (deals: Deal[]) =>
    deals.map((d) => {
      const slug = shareSlug(d.id);
      return {
        city: d.destination.city,
        cc: d.destination.countryCode,
        from: d.origin.code,
        out: d.outbound.date,
        back: d.inbound?.date ?? null,
        price: Math.round(d.price),
        discount: Math.round(d.discount * 100),
        href: shared.has(slug) ? `o/${slug}.html` : `?okazja=${encodeURIComponent(d.id)}`,
      };
    });
  const deals: Record<string, ReturnType<typeof pack>> = { ALL: pack(findDeals(data, base, today).deals) };
  for (const o of homes) deals[o] = pack(findDeals(data, { ...base, origins: [o], mixAirports: false }, today).deals);
  mkdirSync(resolve(outRoot, 'data'), { recursive: true });
  writeFileSync(resolve(outRoot, 'data', 'widget.json'), JSON.stringify({ updated: meta.lastScan?.finishedAt ?? new Date().toISOString(), deals }));

  const code = (q: string, h: number) =>
    esc(`<iframe src="${site}/widget.html${q}" width="340" height="${h}" style="border:0;max-width:100%" loading="lazy" title="Tanie loty — Lot Hunter"></iframe>`);
  const variants: [string, string, number][] = [
    ['Katowice i Kraków, 5 okazji', '?n=5', 380],
    ['Tylko z Katowic, 5 okazji', '?z=KTW&n=5', 380],
    ['Tylko z Krakowa, 5 okazji', '?z=KRK&n=5', 380],
    ['Jasny motyw, 3 okazje', '?n=3&motyw=jasny', 270],
  ];
  writeFileSync(
    resolve(outRoot, 'widzet.html'),
    seoPage({
      title: 'Widżet z tanimi lotami z Katowic i Krakowa na Twoją stronę | Lot Hunter',
      description: 'Darmowy widżet z najlepszymi okazjami lotniczymi z Katowic i Krakowa do wklejenia na blog, forum lub stronę firmy. Aktualizuje się sam co 2 godziny.',
      canonical: `${site}/widzet.html`,
      depth: 0,
      body: `<h1>Widżet z tanimi lotami na Twoją stronę</h1>
<p class="lead">Wklej kod na blog, forum, stronę biura podróży lub firmy — widżet pokazuje najlepsze okazje z Katowic i Krakowa i odświeża się sam przy każdym sprawdzeniu cen (co 2 godziny). Za darmo, bez rejestracji, bez ciasteczek.</p>
${variants
  .map(
    ([label, q, h]) => `<h2>${esc(label)}</h2>
<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start">
<iframe src="widget.html${esc(q)}" width="340" height="${h}" style="border:0;max-width:100%" loading="lazy" title="Podgląd widżetu: ${esc(label)}"></iframe>
<pre style="flex:1;min-width:260px;white-space:pre-wrap;word-break:break-all;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:13px;color:var(--ink2)">${code(q, h)}</pre>
</div>`,
  )
  .join('\n')}
<h2>Ustawienia</h2>
<ul>
<li><b>z</b> — lotnisko wylotu: <code>KTW</code>, <code>KRK</code> albo brak (oba).</li>
<li><b>n</b> — liczba okazji: od 3 do 10 (wysokość ramki: ok. 120 px + 52 px na okazję).</li>
<li><b>motyw</b> — <code>jasny</code> dla jasnych stron; domyślnie ciemny.</li>
</ul>
<p class="note">Widżet otwiera szczegóły okazji w nowej karcie. Wolisz kanał RSS? <a href="rss.xml">rss.xml</a> (wszystkie), <a href="rss-ktw.xml">z Katowic</a>, <a href="rss-krk.xml">z Krakowa</a>.</p>`,
    }),
  );
}

/** Odloty z lotniska w najbliższych 7 dniach: każdy kierunek z godziną i najtańszą ceną dnia. */
function writeDepartures(outRoot: string, data: Dataset, site: string, homes: string[], today: string, checked: string): string[] {
  mkdirSync(resolve(outRoot, 'odloty'), { recursive: true });
  const urls: string[] = [];
  for (const o of homes) {
    const days: string[] = [];
    for (let i = 0; i < 7; i++) days.push(addDays(today, i));
    const rows = days.map((d) => {
      const flights = [...data.calendars]
        .filter(([k]) => k.startsWith(`${o}-`))
        .flatMap(([k, cal]) => {
          const f = cal.get(d);
          return f ? [{ dest: k.split('-')[1], f }] : [];
        })
        .sort((a, b) => (a.f.depTime ?? '').localeCompare(b.f.depTime ?? ''));
      return { d, flights };
    });
    const total = rows.reduce((a, r) => a + r.flights.length, 0);
    const body = `<p class="note"><a href="../tanie-loty.html">Tanie loty</a> › Odloty</p>
<h1>Loty z ${FROM_GEN[o]} (${o}) w najbliższych dniach</h1>
<p class="lead">Kierunki z lotniska ${FROM[o]} od ${day(today)} do ${day(addDays(today, 6))}: godzina wylotu i najtańszy bilet w jedną stronę (${total} lotów w naszych danych).
Gdy na trasie jest kilka lotów dziennie, pokazujemy najtańszy.</p>
${rows
  .map(
    (r) => `<h2>${dow(r.d)} ${day(r.d)}</h2>${
      r.flights.length
        ? `<table class="tbl"><tbody>${r.flights
            .map(({ dest, f }) => {
              const a = data.airports.get(dest);
              return `<tr><td>${f.depTime ? f.depTime.slice(11, 16) : '—'}${f.arrTime ? ` → ${f.arrTime.slice(11, 16)}` : ''}</td><th><a href="../loty/${dest.toLowerCase()}.html">${esc(a?.city ?? dest)}</a> <span class="note">${esc(a?.country ?? '')} · ${dest}</span></th><td>${esc(f.carrier ?? '')}</td><td><b>${zl(f.price)}</b></td></tr>`;
            })
            .join('')}</tbody></table>`
        : '<p class="note">Brak lotów w naszych danych.</p>'
    }`,
  )
  .join('\n')}
<p class="note">Rozkład według danych z ostatniego sprawdzenia cen (${checked}); godziny lokalne. Status lotu (opóźnienia) sprawdź na stronie lotniska.</p>`;
    const url = `${site}/odloty/${o.toLowerCase()}.html`;
    urls.push(url);
    writeFileSync(
      resolve(outRoot, 'odloty', `${o.toLowerCase()}.html`),
      seoPage({
        title: `Loty z ${FROM_GEN[o]} (${o}) w tym tygodniu — kierunki, godziny, ceny | Lot Hunter`,
        description: `Odloty z lotniska ${FROM[o]} ${o} w najbliższych 7 dniach: ${total} lotów, godziny wylotu i najtańsze bilety w jedną stronę.`,
        canonical: url,
        body,
        depth: 1,
      }),
    );
  }
  return urls;
}
