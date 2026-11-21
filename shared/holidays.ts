/**
 * Polskie dni ustawowo wolne, dni urlopu potrzebne na wyjazd i długie weekendy.
 * Od 2025 r. Wigilia (24.12) jest dniem wolnym.
 */
import { addDays, diffDays, toDate } from './dates.ts';

/** Wielkanoc (algorytm Meeusa/Jonesa/Butchera), zwraca YYYY-MM-DD. */
export function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const cache = new Map<number, Map<string, string>>();

/** Dni wolne w roku: data → nazwa. */
export function holidaysOf(year: number): Map<string, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const e = easter(year);
  const fixed: [string, string][] = [
    ['01-01', 'Nowy Rok'],
    ['01-06', 'Trzech Króli'],
    ['05-01', 'Święto Pracy'],
    ['05-03', 'Święto Konstytucji 3 Maja'],
    ['08-15', 'Wniebowzięcie NMP'],
    ['11-01', 'Wszystkich Świętych'],
    ['11-11', 'Święto Niepodległości'],
    ['12-25', 'Boże Narodzenie'],
    ['12-26', 'Drugi dzień świąt'],
  ];
  if (year >= 2025) fixed.push(['12-24', 'Wigilia']);
  const out = new Map<string, string>(fixed.map(([md, n]) => [`${year}-${md}`, n]));
  out.set(e, 'Wielkanoc');
  out.set(addDays(e, 1), 'Poniedziałek Wielkanocny');
  out.set(addDays(e, 49), 'Zielone Świątki');
  out.set(addDays(e, 60), 'Boże Ciało');
  cache.set(year, out);
  return out;
}

export const holidayName = (date: string) => holidaysOf(Number(date.slice(0, 4))).get(date) ?? null;

/** Dzień roboczy: poniedziałek–piątek, nie święto. */
export function isWorkday(date: string) {
  const dow = toDate(date).getUTCDay();
  return dow >= 1 && dow <= 5 && !holidayName(date);
}

export interface LeaveInfo {
  /** Dni poza domem (od dnia wylotu do dnia powrotu włącznie). */
  daysAway: number;
  /** Dni urlopu do wzięcia (dni robocze w czasie wyjazdu). */
  leave: number;
  /** Święta w czasie wyjazdu. */
  holidays: string[];
}

/**
 * Ile dni urlopu wymaga wyjazd. Dzień wylotu się nie liczy, gdy samolot startuje o 17:00 lub później
 * (da się polecieć po pracy).
 */
export function leaveFor(outDate: string, outDep: string | null, backDate: string): LeaveInfo {
  const daysAway = diffDays(outDate, backDate) + 1;
  let leave = 0;
  const holidays: string[] = [];
  for (let i = 0; i < daysAway; i++) {
    const day = addDays(outDate, i);
    const h = holidayName(day);
    if (h && !holidays.includes(h)) holidays.push(h);
    if (!isWorkday(day)) continue;
    if (i === 0 && outDep && Number(outDep.slice(11, 13)) >= 17) continue;
    leave++;
  }
  return { daysAway, leave, holidays };
}

export interface LongWeekend {
  id: string;
  name: string;
  start: string;
  end: string;
  days: number;
  leave: number;
  leaveDates: string[];
  /** Ferie lub przerwa szkolna (shared/school.ts): wyjazd w dowolnych dniach w tym okresie, nie na cały okres. */
  school?: boolean;
  /** Województwa (ferie zimowe). */
  region?: string;
}

function periodName(names: Set<string>) {
  if (names.has('Boże Narodzenie') && names.has('Nowy Rok')) return 'Święta i Nowy Rok';
  if (names.has('Boże Narodzenie') || names.has('Wigilia')) return 'Boże Narodzenie';
  if (names.has('Nowy Rok') && names.has('Trzech Króli')) return 'Nowy Rok i Trzech Króli';
  if (names.has('Wielkanoc')) return 'Wielkanoc';
  if (names.has('Święto Pracy') || names.has('Święto Konstytucji 3 Maja')) return 'Majówka';
  if (names.has('Wszystkich Świętych') && names.has('Święto Niepodległości')) return 'Listopadowe święta';
  return [...names][0] ?? 'Długi weekend';
}

/**
 * Długie weekendy w zakresie dat: dla każdego święta (lub grupy bliskich świąt) najdłuższy ciąg dni wolnych
 * bez urlopu oraz warianty z 1–4 dniami urlopu, jeśli każdy dzień urlopu daje co najmniej 2 dni wolnego więcej.
 */
export function longWeekends(from: string, to: string): LongWeekend[] {
  const days: { date: string; free: boolean; holiday: string | null }[] = [];
  for (let d = addDays(from, -10); d <= addDays(to, 10); d = addDays(d, 1)) {
    days.push({ date: d, free: !isWorkday(d), holiday: holidayName(d) });
  }
  // grupy świąt oddalonych o ≤ 4 dni (np. 1 i 3 maja; Wigilia + święta)
  const groups: number[][] = [];
  days.forEach((x, i) => {
    if (!x.holiday) return;
    const last = groups[groups.length - 1];
    if (last && i - last[last.length - 1] <= 4) last.push(i);
    else groups.push([i]);
  });

  const out: LongWeekend[] = [];
  for (const g of groups) {
    let prevDays = 0;
    let prevLeave = 0;
    for (let leave = 0; leave <= 4; leave++) {
      // najdłuższe okno zawierające święto z dokładnie `leave` dniami roboczymi, zaczynające i kończące się dniem wolnym
      let best: { s: number; e: number } | null = null;
      for (let s = Math.max(0, g[0] - 12); s <= g[0]; s++) {
        for (let e = g[g.length - 1]; e < Math.min(days.length, g[g.length - 1] + 13); e++) {
          let work = 0;
          for (let k = s; k <= e; k++) if (!days[k].free) work++;
          if (work !== leave || !days[s].free || !days[e].free) continue;
          if (!best || e - s > best.e - best.s) best = { s, e };
        }
      }
      if (!best) continue;
      const len = best.e - best.s + 1;
      if (len < 3) continue;
      // każdy dodatkowy dzień urlopu musi dać co najmniej 1,5 dnia wolnego więcej
      if (prevDays && len - prevDays < 1.5 * (leave - prevLeave)) continue;
      prevDays = len;
      prevLeave = leave;
      const leaveDates: string[] = [];
      for (let k = best.s; k <= best.e; k++) if (!days[k].free) leaveDates.push(days[k].date);
      const start = days[best.s].date;
      const end = days[best.e].date;
      if (end < from || start > to || out.some((w) => w.id === `${start}_${end}`)) continue;
      const names = new Set(days.slice(best.s, best.e + 1).flatMap((x) => (x.holiday ? [x.holiday] : [])));
      out.push({ id: `${start}_${end}`, name: periodName(names), start, end, days: len, leave, leaveDates });
    }
  }
  return out;
}
