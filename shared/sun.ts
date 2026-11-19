/**
 * Słońce i czas lokalny — bez zewnętrznych danych.
 * Wschód i zachód słońca ze wzorów NOAA (dokładność ok. 1–2 min, wystarczy do planowania).
 */

const rad = Math.PI / 180;

const formatters = new Map<string, Intl.DateTimeFormat | null>();
const formatter = (tz: string) => {
  if (!formatters.has(tz)) {
    try {
      formatters.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }));
    } catch {
      formatters.set(tz, null); // nieznana strefa
    }
  }
  return formatters.get(tz) ?? null;
};

/** Przesunięcie strefy czasowej względem UTC w minutach w danej chwili (np. Europe/Warsaw latem = 120). */
export function tzOffsetMin(tz: string | null | undefined, utcMs: number): number | null {
  if (!tz) return null;
  const f = formatter(tz);
  if (!f) return null;
  try {
    const parts = f.formatToParts(new Date(utcMs));
    const name = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
    if (!m) return name === 'GMT' ? 0 : null;
    return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
  } catch {
    return null;
  }
}

/** Czas lokalny "YYYY-MM-DDTHH:MM" w strefie tz → milisekundy UTC (bez strefy: traktujemy jak UTC). */
export function localToUtc(local: string, tz: string | null | undefined): number {
  const naive = Date.parse(`${local.slice(0, 16)}:00Z`);
  // dwa przybliżenia wystarczą także przy zmianie czasu
  let off = tzOffsetMin(tz, naive) ?? 0;
  off = tzOffsetMin(tz, naive - off * 60e3) ?? off;
  return naive - off * 60e3;
}

/** Milisekundy UTC → czas lokalny "YYYY-MM-DDTHH:MM" w strefie tz. */
export function utcToLocal(utcMs: number, tz: string | null | undefined): string {
  const off = tzOffsetMin(tz, utcMs) ?? 0;
  return new Date(utcMs + off * 60e3).toISOString().slice(0, 16);
}

export interface SunDay {
  /** Długość dnia w godzinach (od wschodu do zachodu). */
  hours: number;
  /** Wschód i zachód słońca w czasie lokalnym "HH:MM" (null, gdy nie znamy strefy). */
  sunrise: string | null;
  sunset: string | null;
}

/** Długość dnia oraz wschód i zachód słońca w danym miejscu i dniu. */
export function sunDay(lat: number, lon: number, date: string, tz?: string | null): SunDay {
  const day0 = Date.UTC(Number(date.slice(0, 4)), 0, 1);
  const noon = Date.parse(`${date}T12:00:00Z`);
  const n = Math.floor((noon - day0) / 864e5);
  const g = ((2 * Math.PI) / 365) * n;
  const eqt =
    229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH >= 1) return { hours: 0, sunrise: null, sunset: null }; // noc polarna
  if (cosH <= -1) return { hours: 24, sunrise: null, sunset: null }; // dzień polarny
  const ha = Math.acos(cosH) / rad;
  const riseMin = 720 - 4 * (lon + ha) - eqt;
  const setMin = 720 - 4 * (lon - ha) - eqt;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const clock = (min: number) => (tz ? utcToLocal(midnight + min * 60e3, tz).slice(11, 16) : null);
  return { hours: Math.round(((setMin - riseMin) / 60) * 10) / 10, sunrise: clock(riseMin), sunset: clock(setMin) };
}
