/**
 * Eksport do kalendarza (.ics, RFC 5545): loty z przypomnieniami, nocleg i plan dnia.
 * Godziny lotów są lokalne dla lotniska — zamieniamy je na UTC według strefy czasowej lotniska,
 * więc wydarzenie pokazuje się o właściwej porze w każdym kalendarzu.
 */
import { localToUtc } from '../../../shared/sun';
import { flightMinutes } from '../../../shared/onsite';
import type { Deal, Leg } from './api';

export interface IcsEvent {
  uid: string;
  title: string;
  /** Czas UTC (ms) albo cały dzień (YYYY-MM-DD). */
  start: number | string;
  /** Koniec: UTC (ms) albo dzień po ostatnim dniu (YYYY-MM-DD, jak w RFC). */
  end: number | string;
  location?: string;
  description?: string;
  url?: string;
  /** Przypomnienia: minuty przed początkiem. */
  alarms?: { minutes: number; text: string }[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const utcStamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
};
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Zawijanie linii do 75 bajtów (RFC 5545), bez dzielenia znaków UTF-8. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function buildIcs(events: IcsEvent[], name = 'Lot Hunter'): string {
  const now = utcStamp(Date.now());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lot Hunter//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@lot-hunter.xyz`, `DTSTAMP:${now}`, `SUMMARY:${esc(e.title)}`);
    if (typeof e.start === 'string') {
      lines.push(`DTSTART;VALUE=DATE:${e.start.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${String(e.end).replace(/-/g, '')}`);
    } else {
      lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(e.end as number)}`);
    }
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    for (const a of e.alarms ?? []) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(a.text)}`, `TRIGGER:-PT${a.minutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadIcs(ics: string, filename: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Lot jako wydarzenie: wylot w strefie lotniska wylotu, przylot w strefie lotniska przylotu. */
export function flightEvent(
  leg: Leg,
  from: { code: string; name: string; city: string; tz?: string | null },
  to: { code: string; name: string; city: string; tz?: string | null },
  distKm: number | null,
  link: string | null,
): IcsEvent | null {
  if (!leg.depTime) return null;
  const dep = localToUtc(leg.depTime.slice(0, 16), from.tz ?? 'Europe/Warsaw');
  const arr = leg.arrTime ? localToUtc(leg.arrTime.slice(0, 16), to.tz ?? 'Europe/Warsaw') : dep + flightMinutes(distKm ?? 1500) * 60_000;
  return {
    uid: `lot-${leg.from}-${leg.to}-${leg.date}`,
    title: `✈ ${from.city} → ${to.city} (${leg.from}–${leg.to})${leg.carrier ? `, ${leg.carrier}` : ''}`,
    start: dep,
    end: arr > dep ? arr : dep + 60 * 60_000,
    location: `Lotnisko ${from.name} (${from.code})`,
    description: [
      `Wylot ${leg.depTime.slice(11, 16)} czasu lokalnego, przylot ${leg.arrTime ? leg.arrTime.slice(11, 16) : 'ok. ' + new Date(arr).toISOString().slice(11, 16) + ' UTC'}.`,
      'Bądź na lotnisku najpóźniej 2 godziny przed odlotem.',
      'Odprawa online: u tanich linii zwykle bezpłatna od 24 h przed wylotem.',
      link ? `Rezerwacja: ${link}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    url: link ?? undefined,
    alarms: [
      { minutes: 3 * 60, text: 'Za 3 godziny wylot — czas na lotnisko' },
    ],
  };
}

/** Strony odprawy online przewoźników. */
const CHECKIN: Record<string, string> = {
  Ryanair: 'https://www.ryanair.com/pl/pl/check-in',
  'Wizz Air': 'https://wizzair.com/pl-pl/#/check-in',
  LOT: 'https://www.lot.com/pl/pl/odprawa-online',
};

/**
 * Odprawa online jako osobne wydarzenie: 24 h przed wylotem (od tej chwili u tanich linii bezpłatna),
 * z przypomnieniem o czasie i linkiem do strony przewoźnika. Bez godziny lotu — nie da się jej wyznaczyć.
 */
export function checkInEvent(flight: IcsEvent, leg: Leg): IcsEvent {
  const start = (flight.start as number) - 24 * 3600_000;
  const url = (leg.carrier && CHECKIN[leg.carrier]) || CHECKIN.Ryanair;
  return {
    uid: `odprawa-${leg.from}-${leg.to}-${leg.date}`,
    title: `✅ Odprawa online: ${leg.from}–${leg.to}${leg.carrier ? ` (${leg.carrier})` : ''}`,
    start,
    end: start + 15 * 60_000,
    description: [
      'Od teraz odprawa online jest bezpłatna (u Ryanair od 24 h przed wylotem; z płatnym miejscem nawet 60 dni wcześniej).',
      'Karta pokładowa w aplikacji przewoźnika albo wydrukowana. Na lotnisku bez odprawy online — dodatkowa opłata.',
      `Odprawa: ${url}`,
    ].join('\n'),
    url,
    alarms: [{ minutes: 0, text: 'Odprawa online jest już otwarta' }],
  };
}

/** Okazja → wydarzenia: oba loty (z odprawą online) i nocleg (gdy jest hotel na dokładne daty). */
export function dealEvents(d: Deal): IcsEvent[] {
  const ev: IcsEvent[] = [];
  const out = flightEvent(d.outbound, d.origin, d.destination, d.distanceKm, d.bookLink ?? d.outbound.link);
  if (out) ev.push(checkInEvent(out, d.outbound), out);
  if (d.inbound) {
    const back = flightEvent(d.inbound, d.returnFrom ?? d.destination, d.returnTo ?? d.origin, d.distanceKm, d.inbound.link ?? d.bookLink);
    if (back) ev.push(checkInEvent(back, d.inbound), back);
  }
  if (d.stay) {
    const h = d.hotel?.exact ? d.hotel.offers[0] : null;
    ev.push({
      uid: `pobyt-${d.id.replace(/[^a-z0-9]/gi, '')}`,
      title: `${d.destination.city}${h ? `: ${h.name}` : ''}`,
      start: d.stay.checkIn,
      end: d.stay.checkOut,
      location: h?.name ?? d.destination.city,
      description: `Pobyt w ${d.destination.city}, ${d.stay.nights} ${d.stay.nights === 1 ? 'noc' : 'nocy'}. Zaplanowane w Lot Hunter.`,
    });
  }
  return ev;
}
