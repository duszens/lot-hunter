/**
 * Siatka cen trasy: dzień wylotu × liczba nocy (wylot + powrót, najtańsze loty dnia). Zielone = taniej niż typowo.
 */
import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import type { RouteCalendar } from '../lib/api';
import { addDays } from '../../../shared/dates';
import { dayShort, money } from '../lib/format';

export function RouteMatrix({ cal, outDate, nights }: { cal: RouteCalendar; outDate: string; nights: number }) {
  const [open, setOpen] = useState(false);
  const out = new Map(cal.outbound.prices.map((p) => [p.date, p.price]));
  const back = new Map(cal.inbound.prices.map((p) => [p.date, p.price]));
  const typical = cal.outbound.typical != null && cal.inbound.typical != null ? cal.outbound.typical + cal.inbound.typical : null;
  const maxN = Math.max(7, Math.min(14, nights + 3));
  const ns = Array.from({ length: maxN }, (_, i) => i + 1);
  const start = addDays(outDate, -10);
  const dates = Array.from({ length: 35 }, (_, i) => addDays(start, i)).filter((d) => out.has(d));
  const cell = (d: string, n: number) => {
    const a = out.get(d);
    const b = back.get(addDays(d, n));
    return a != null && b != null ? a + b : null;
  };
  const all = dates.flatMap((d) => ns.map((n) => cell(d, n))).filter((v): v is number => v != null);
  if (!all.length) return null;
  const min = Math.min(...all);
  const max = Math.max(...all);

  return (
    <div className="rounded-lg border border-line sm:col-span-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] font-semibold text-ink-2 hover:text-ink">
        <CalendarRange size={15} className="text-muted" aria-hidden="true" />
        Siatka cen: dzień wylotu × liczba nocy
        <span className="ml-auto font-normal text-muted">od {money(min)} za oba loty</span>
      </button>
      {open && (
        <div className="overflow-x-auto px-3 pb-3">
          <table className="border-separate border-spacing-0.5 text-[12px] tabular-nums">
            <thead>
              <tr>
                <th className="pr-2 text-left font-normal text-muted">wylot \ noce</th>
                {ns.map((n) => (
                  <th key={n} className="min-w-[2.6rem] text-center font-normal text-muted">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.map((d) => (
                <tr key={d}>
                  <th className="whitespace-nowrap pr-2 text-left font-normal text-ink-2">{dayShort(d)}</th>
                  {ns.map((n) => {
                    const v = cell(d, n);
                    const sel = d === outDate && n === nights;
                    const t = v == null ? 0 : max === min ? 0.5 : (v - min) / (max - min);
                    const cheap = v != null && typical != null && v <= typical * 0.75;
                    return (
                      <td
                        key={n}
                        title={v == null ? `${dayShort(d)}, ${n} n.: brak lotu` : `${dayShort(d)} → ${dayShort(addDays(d, n))}: ${money(v)}`}
                        className={`rounded px-1 py-0.5 text-center ${sel ? 'outline outline-2 outline-magenta' : ''} ${v == null ? 'text-line-2' : cheap ? 'font-semibold text-bg' : 'text-ink'}`}
                        style={{
                          background: v == null ? 'transparent' : cheap ? `color-mix(in srgb, var(--green) ${Math.round(100 - t * 50)}%, var(--panel-2))` : `color-mix(in srgb, var(--bar) ${Math.round(40 + t * 60)}%, var(--panel-2))`,
                        }}
                      >
                        {v == null ? '·' : Math.round(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[12px] text-muted">
            Suma najtańszych lotów dnia w obie strony (zł, za osobę). Zielone: co najmniej 25% taniej niż typowo. Ramka: ta okazja.
          </p>
        </div>
      )}
    </div>
  );
}
