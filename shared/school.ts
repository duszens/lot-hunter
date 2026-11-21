/**
 * Ferie i przerwy szkolne (kalendarz MEN). Rok szkolny 2026/2027 — ogłoszony 19.05.2026.
 * Okresy obejmują weekendy przed i po przerwie (pierwszy i ostatni dzień wolny od szkoły).
 * Na kolejny rok szkolny trzeba dopisać nowe terminy (MEN ogłasza je zwykle w maju).
 */
import { isWorkday, type LongWeekend } from './holidays.ts';
import { diffDays } from './dates.ts';

export const SCHOOL_BREAKS: { id: string; name: string; region?: string; start: string; end: string }[] = [
  { id: 'szk:2026-swieta', name: 'Przerwa świąteczna', start: '2026-12-23', end: '2027-01-03' },
  { id: 'szk:2027-ferie-1', name: 'Ferie zimowe', region: 'śląskie, dolnośląskie, opolskie, podkarpackie, łódzkie, podlaskie', start: '2027-01-16', end: '2027-01-31' },
  { id: 'szk:2027-ferie-2', name: 'Ferie zimowe', region: 'mazowieckie, lubelskie, pomorskie, świętokrzyskie', start: '2027-01-30', end: '2027-02-14' },
  { id: 'szk:2027-ferie-3', name: 'Ferie zimowe', region: 'małopolskie, wielkopolskie, kujawsko-pomorskie, lubuskie, warmińsko-mazurskie, zachodniopomorskie', start: '2027-02-13', end: '2027-02-28' },
  { id: 'szk:2027-wielkanoc', name: 'Przerwa wielkanocna', start: '2027-03-25', end: '2027-03-30' },
  { id: 'szk:2027-wakacje', name: 'Wakacje', start: '2027-06-26', end: '2027-08-31' },
];

/** Przerwy szkolne kończące się po `from` (dni urlopu = dni robocze dla rodziców). */
export function schoolBreaks(from: string): LongWeekend[] {
  return SCHOOL_BREAKS.filter((b) => b.end > from).map((b) => {
    const leaveDates: string[] = [];
    for (let d = b.start, i = 0; d <= b.end; i++, d = new Date(Date.parse(`${b.start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10)) {
      if (isWorkday(d)) leaveDates.push(d);
    }
    return {
      id: b.id,
      name: b.region ? `${b.name}: ${b.region.split(',')[0]}` : b.name,
      start: b.start,
      end: b.end,
      days: diffDays(b.start, b.end) + 1,
      leave: leaveDates.length,
      leaveDates,
      school: true,
      region: b.region,
    };
  });
}
