/**
 * Raport cen (raport.html), odświeżany przy każdym skanie: co potaniało w ostatnim tygodniu, najtańsze wyjazdy
 * na najbliższy miesiąc, najlepsze okazje, weekendy i ferie. Statyczny HTML dla wyszukiwarek i do udostępniania.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findDeals, type Dataset, type Deal, type DealQuery } from '../../shared/engine.ts';
import type { Meta } from '../../shared/static-data.ts';
import { addDays } from '../../shared/dates.ts';
import { schoolBreaks } from '../../shared/school.ts';
import { shareSlug } from '../../shared/share.ts';
import { config } from './config.ts';
import { weeklyChanges } from './route-history.ts';
import { reportPage } from './seo.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const FROM: Record<string, string> = { KTW: 'Katowice', KRK: 'Kraków' };

const BASE: DealQuery = {
  origins: config.homeOrigins,
  tripType: 'return',
  minNights: 2,
  maxNights: 7,
  mixAirports: true,
  minDiscount: 0.25,
  perRoute: 1,
  sort: 'score',
  limit: 10,
};

function dealList(deals: Deal[], shared: Set<string>) {
  if (!deals.length) return '<p class="note">Brak wyjazdów w tym okresie.</p>';
  return `<table class="tbl"><thead><tr><th>kierunek</th><th>termin</th><th>skąd</th><th>loty</th><th>z noclegiem</th></tr></thead><tbody>${deals
    .map((d) => {
      const slug = shareSlug(d.id);
      const href = shared.has(slug) ? `o/${slug}.html` : `./?okazja=${encodeURIComponent(d.id)}`;
      return `<tr><th><a href="${href}">${esc(d.destination.city)}</a> <span class="note">${esc(d.destination.country)}</span></th><td>${day(d.outbound.date)}${
        d.inbound ? `–${day(d.inbound.date)}` : ''
      }</td><td>${FROM[d.origin.code] ?? d.origin.code}</td><td><b>${zl(d.price)}</b>${d.discount >= 0.15 ? ` <span class="g">−${Math.round(d.discount * 100)}%</span>` : ''}</td><td>${
        d.hotel ? `${d.hotel.exact ? '' : 'ok. '}${zl(d.hotel.perPerson)}` : '—'
      }</td></tr>`;
    })
    .join('')}</tbody></table>`;
}

export function writeReport(outRoot: string, data: Dataset, meta: Meta, today: string, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, '');
  const shared = new Set(meta.shared ?? []);
  const name = (code: string) => data.airports.get(code)?.city ?? code;

  // spadki i wzrosty najtańszej ceny tras w tygodniu
  const changes = weeklyChanges(today, config.homeOrigins).filter((c) => Math.abs(c.now - c.from) >= 10);
  const drops = changes.filter((c) => c.change < 0).sort((a, b) => a.change - b.change).slice(0, 10);
  const rises = changes.filter((c) => c.change > 0).sort((a, b) => b.change - a.change).slice(0, 5);
  const all = weeklyChanges(today, config.homeOrigins);
  const sorted = all.map((c) => c.change).sort((a, b) => a - b);
  const mid = sorted.length ? sorted[sorted.length >> 1] : 0;
  const since = all.length ? all.map((c) => c.fromDay).sort()[0] : today;

  const top = findDeals(data, { ...BASE, minDiscount: 0.35 }, today).deals;
  const soon = findDeals(data, { ...BASE, dateTo: addDays(today, 30), minDiscount: -1, sort: 'price' }, today).deals;
  const weekends = findDeals(data, { ...BASE, weekendOnly: true, minNights: 1, maxNights: 4, minDiscount: -1, sort: 'price' }, today).deals;
  const ferie = schoolBreaks(today)
    .filter((b) => b.region && b.end > today && b.start <= addDays(today, 180))
    .slice(0, 3)
    .map((b) => ({
      b,
      deals: findDeals(
        data,
        { ...BASE, dateFrom: addDays(b.start, -1), dateTo: addDays(b.end, -1), backFrom: b.start, backTo: b.end, minNights: 3, maxNights: 7, minDiscount: -1, sort: 'price', limit: 6 },
        today,
      ).deals,
    }));

  const changeRow = (c: (typeof changes)[number]) => {
    const [o, d] = c.key.split('-');
    return `<tr><th><a href="loty/${d.toLowerCase()}.html">${esc(name(d))}</a></th><td>${FROM[o] ?? o}</td><td>${zl(c.from)} → <b>${zl(c.now)}</b></td><td class="${c.change < 0 ? 'g' : 'a'}">${c.change > 0 ? '+' : '−'}${Math.abs(Math.round(c.change * 100))}%</td></tr>`;
  };
  const changeTable = (xs: typeof changes) =>
    `<table class="tbl"><thead><tr><th>kierunek</th><th>z</th><th>najtańszy lot w jedną stronę</th><th>zmiana</th></tr></thead><tbody>${xs.map(changeRow).join('')}</tbody></table>`;

  const dateTxt = new Date(`${today}T12:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const body = `
<h1>Raport cen lotów z Katowic i Krakowa</h1>
<p class="lead">Stan na ${dateTxt}. Porównanie z ${day(since)}: ${all.length} tras, mediana zmiany najtańszego biletu <b>${mid > 0 ? '+' : mid < 0 ? '−' : ''}${Math.abs(Math.round(mid * 100))}%</b>. Raport aktualizuje się co 2 godziny.</p>
<div class="cta"><a class="btn primary" href="./">Wszystkie okazje</a><a class="btn ghost" href="rss.xml">Kanał RSS</a></div>
${drops.length ? `<h2>Najbardziej potaniały w tym tygodniu</h2>${changeTable(drops)}` : '<p class="note">Historia cen jest jeszcze krótka — zestawienie spadków pojawi się po kilku dniach obserwacji.</p>'}
<h2>Najlepsze okazje teraz</h2>
<p class="note">Loty tam i z powrotem co najmniej 35% taniej niż zwykle, 2–7 nocy, cena za osobę.</p>
${dealList(top, shared)}
<h2>Najtaniej w najbliższym miesiącu</h2>
${dealList(soon, shared)}
<h2>Najtańsze weekendy</h2>
<p class="note">Wylot czw–sob, powrót nd–pn.</p>
${dealList(weekends, shared)}
${ferie
  .map(
    ({ b, deals }) => `<h2>${esc(b.name.split(':')[0])} ${day(b.start)}–${day(b.end)} <span class="note">(${esc(b.region ?? '')})</span></h2>
${dealList(deals, shared)}`,
  )
  .join('\n')}
${rises.length ? `<h2>Podrożały</h2>${changeTable(rises)}` : ''}
<p class="note">Ceny lotów za osobę, bez bagażu rejestrowanego (Ryanair, Wizz Air i inni). „Z noclegiem” — loty i połowa pokoju 2-osobowego w hotelu na te daty (Xotelo). Zmiana tygodniowa dotyczy najtańszego biletu w jedną stronę na trasie (dowolny termin w najbliższych miesiącach).</p>`;

  writeFileSync(
    resolve(outRoot, 'raport.html'),
    reportPage({
      title: `Raport cen lotów z Katowic i Krakowa — ${dateTxt} | Lot Hunter`,
      description: `Co potaniało w tym tygodniu, najtańsze wyjazdy na najbliższy miesiąc, najlepsze okazje, weekendy i ferie z Katowic i Krakowa. Stan na ${dateTxt}.`,
      canonical: `${site}/raport.html`,
      body,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: `Raport cen lotów z Katowic i Krakowa — ${dateTxt}`,
        dateModified: new Date().toISOString(),
        author: { '@type': 'Organization', name: 'Lot Hunter' },
      },
    }),
  );
}
