/**
 * Kanały RSS z okazjami (rss.xml, rss-ktw.xml, rss-krk.xml, rss-do-300.xml, rss-weekendy.xml) i „okazja dnia”.
 * Bez serwera: pliki powstają przy każdym skanie. Czytnik RSS (Feedly, Inoreader, telefon) albo IFTTT/Zapier
 * przekazuje nowe pozycje dalej — np. na Telegram czy e-mail. To namiastka powiadomień.
 *
 * Pozycja = okazja w danej cenie: identyfikator to id okazji + cena, więc spadek ceny pojawia się jako nowa pozycja.
 * Data pierwszego pojawienia się pozycji jest zapamiętana w data/feed-state.json (katalog data/ przechodzi
 * między uruchomieniami przez cache GitHub Actions).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findDeals, type Dataset, type Deal, type DealQuery } from '../../shared/engine.ts';
import { shareSlug } from '../../shared/share.ts';
import type { DealOfDay } from '../../shared/static-data.ts';
import { config, ROOT } from './config.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const FROM: Record<string, string> = { KTW: 'z Katowic', KRK: 'z Krakowa', WRO: 'z Wrocławia', OSR: 'z Ostrawy', RZE: 'z Rzeszowa' };

export interface Feed {
  file: string;
  title: string;
  description: string;
  query: Partial<DealQuery>;
}

export const FEEDS: Feed[] = [
  { file: 'rss.xml', title: 'Lot Hunter — najlepsze okazje z Katowic i Krakowa', description: 'Loty tam i z powrotem wyraźnie tańsze niż zwykle.', query: {} },
  { file: 'rss-ktw.xml', title: 'Lot Hunter — okazje z Katowic', description: 'Okazje z lotniska Katowice-Pyrzowice.', query: { origins: ['KTW'] } },
  { file: 'rss-krk.xml', title: 'Lot Hunter — okazje z Krakowa', description: 'Okazje z lotniska Kraków-Balice.', query: { origins: ['KRK'] } },
  { file: 'rss-do-300.xml', title: 'Lot Hunter — wyjazdy do 300 zł', description: 'Loty tam i z powrotem do 300 zł na osobę, od najtańszych.', query: { maxPrice: 300, sort: 'price' } },
  { file: 'rss-weekendy.xml', title: 'Lot Hunter — okazje na weekend', description: 'Wylot czw–sob, powrót nd–pn, do 4 nocy.', query: { weekendOnly: true, minNights: 1, maxNights: 4 } },
];

const BASE: DealQuery = {
  origins: config.homeOrigins,
  tripType: 'return',
  minNights: 2,
  maxNights: 7,
  mixAirports: true,
  minDiscount: 0.3,
  perRoute: 1,
  sort: 'score',
  limit: 40,
};

const STATE = resolve(ROOT, 'data/feed-state.json');
type State = { items: Record<string, string>; pick?: { day: string; id: string } };

function loadState(): State {
  try {
    if (existsSync(STATE)) return { items: {}, ...JSON.parse(readFileSync(STATE, 'utf8')) };
  } catch {
    // uszkodzony plik — zaczynamy od nowa
  }
  return { items: {} };
}

function dealUrl(site: string, d: Deal, shared: Set<string>) {
  const slug = shareSlug(d.id);
  return shared.has(slug) ? `${site}/o/${slug}.html` : `${site}/?okazja=${encodeURIComponent(d.id)}`;
}

function itemXml(site: string, d: Deal, shared: Set<string>, pub: string) {
  const back = d.returnTo && d.returnTo.code !== d.origin.code ? `, powrót do ${d.returnTo.code}` : '';
  const title = `${d.destination.city} ${zl(d.price)} (−${Math.round(d.discount * 100)}%) · ${day(d.outbound.date)}${d.inbound ? `–${day(d.inbound.date)}` : ''} ${FROM[d.origin.code] ?? `z ${d.origin.code}`}`;
  const parts = [
    `${d.destination.city}, ${d.destination.country}: loty ${d.inbound ? 'tam i z powrotem' : 'w jedną stronę'} ${zl(d.price)} za osobę, zwykle ${zl(d.typicalPrice)}.`,
    `Wylot ${day(d.outbound.date)} ${FROM[d.origin.code] ?? d.origin.code}${d.inbound ? `, powrót ${day(d.inbound.date)} (${d.nights} ${d.nights === 1 ? 'noc' : (d.nights ?? 0) < 5 ? 'noce' : 'nocy'})${back}` : ''}.`,
    d.weather ? `Pogoda: zwykle ${Math.round(d.weather.tmax)}°C w dzień${d.weather.sea != null && d.weather.sea >= 18 ? `, woda ${Math.round(d.weather.sea)}°C` : ''}.` : '',
    d.hotel ? `Razem z noclegiem ${d.hotel.exact ? '' : 'ok. '}${zl(d.hotel.perPerson)} na osobę.` : '',
    d.leave ? (d.leave.leave === 0 ? 'Bez brania urlopu.' : d.leave.leave === 1 ? '1 dzień urlopu.' : `${d.leave.leave} dni urlopu.`) : '',
  ].filter(Boolean);
  const guid = `${d.id}:${Math.round(d.price)}`;
  return `<item>
<title>${esc(title)}</title>
<link>${esc(dealUrl(site, d, shared))}</link>
<guid isPermaLink="false">${esc(guid)}</guid>
<pubDate>${new Date(pub).toUTCString()}</pubDate>
<category>${esc(d.destination.country)}</category>
<description>${esc(parts.join(' '))}</description>
</item>`;
}

/** Zapisuje kanały RSS i zwraca okazję dnia. */
export function writeFeeds(outRoot: string, data: Dataset, today: string, site: string, sharedSlugs: string[]): DealOfDay | null {
  const state = loadState();
  const now = new Date().toISOString();
  const shared = new Set(sharedSlugs);
  const seen = new Set<string>();
  let top: Deal[] = [];
  for (const f of FEEDS) {
    const deals = findDeals(data, { ...BASE, ...f.query }, today).deals;
    if (f.file === 'rss.xml') top = deals;
    const items = deals.map((d) => {
      const guid = `${d.id}:${Math.round(d.price)}`;
      seen.add(guid);
      state.items[guid] ??= now;
      return { d, pub: state.items[guid] };
    });
    // najnowsze na górze
    items.sort((a, b) => b.pub.localeCompare(a.pub) || b.d.score - a.d.score);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(f.title)}</title>
<link>${esc(site)}/</link>
<atom:link href="${esc(`${site}/${f.file}`)}" rel="self" type="application/rss+xml"/>
<description>${esc(f.description)} Ceny za osobę, bez bagażu rejestrowanego; aktualizacja co 2 godziny.</description>
<language>pl</language>
<lastBuildDate>${new Date(now).toUTCString()}</lastBuildDate>
<ttl>120</ttl>
${items.map((x) => itemXml(site, x.d, shared, x.pub)).join('\n')}
</channel>
</rss>
`;
    writeFileSync(resolve(outRoot, f.file), xml);
  }
  // pozycje, których od 30 dni nie ma w żadnym kanale, zapominamy
  const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
  for (const [g, t] of Object.entries(state.items)) if (!seen.has(g) && t < cutoff) delete state.items[g];

  // okazja dnia: najlepsza okazja z wylotem za co najmniej 3 dni; ta sama przez cały dzień, póki jest aktualna
  const minOut = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 864e5).toISOString().slice(0, 10);
  const eligible = top.filter((d) => d.outbound.date >= minOut);
  let pick = state.pick?.day === today ? eligible.find((d) => d.id === state.pick!.id) : undefined;
  pick ??= eligible[0];
  if (pick) state.pick = { day: today, id: pick.id };
  writeFileSync(STATE, JSON.stringify(state));
  return pick
    ? {
        day: today,
        id: pick.id,
        city: pick.destination.city,
        countryCode: pick.destination.countryCode,
        origin: pick.origin.code,
        price: Math.round(pick.price),
        typical: pick.typicalPrice,
        discount: pick.discount,
        out: pick.outbound.date,
        back: pick.inbound?.date ?? null,
        tmax: pick.weather ? Math.round(pick.weather.tmax) : null,
        perPerson: pick.hotel ? Math.round(pick.hotel.perPerson) : null,
      }
    : null;
}
