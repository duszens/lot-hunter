const pln = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });

export const money = (n: number) => `${pln.format(Math.round(n))} zł`;
export const num = (n: number) => pln.format(n);
export const pct = (x: number) => `${Math.round(x * 100)}%`;

const d = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const dayShort = (s: string) =>
  cap(new Intl.DateTimeFormat('pl-PL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d(s)));

export const dayLong = (s: string) =>
  new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d(s));

export const dayBoard = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;

export const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d(`${ym}-15`));

const MONTH_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
/** „w listopadzie 2026” */
export const monthIn = (ym: string) => `w ${MONTH_LOC[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export const monthShort = (ym: string) =>
  new Intl.DateTimeFormat('pl-PL', { month: 'short', timeZone: 'UTC' }).format(d(`${ym}-15`)).replace('.', '');

export const time = (iso: string | null) => (iso && iso.length >= 16 ? iso.slice(11, 16) : null);

export function nightsLabel(n: number) {
  if (n === 1) return '1 noc';
  const last = n % 10;
  const teen = n % 100 >= 12 && n % 100 <= 14;
  return `${n} ${!teen && last >= 2 && last <= 4 ? 'noce' : 'nocy'}`;
}

export function ago(iso: string) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'przed chwilą';
  if (min < 60) return `${min} min temu`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} godz. temu`;
  const days = Math.round(h / 24);
  return days === 1 ? 'wczoraj' : `${days} dni temu`;
}

export const flagEmoji = (cc: string) =>
  cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '';

export const tierLabel = { exceptional: 'Wyjątkowa okazja', great: 'Świetna cena', good: 'Dobra cena' } as const;
