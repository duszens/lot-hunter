/** Proste operacje na datach w formacie YYYY-MM-DD (bez stref czasowych). */

export const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const fmt = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fmt(new Date(toDate(s).getTime() + n * 864e5));
export const diffDays = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 864e5);

/** Dzisiejsza data w strefie Europe/Warsaw. */
export const todayPL = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());

/** Dzieli zakres na kawałki o maks. długości `days`. */
export function chunkRange(from: string, to: string, days: number): [string, string][] {
  const out: [string, string][] = [];
  let cur = from;
  while (cur <= to) {
    const end = addDays(cur, days - 1);
    out.push([cur, end < to ? end : to]);
    cur = addDays(end, 1);
  }
  return out;
}
