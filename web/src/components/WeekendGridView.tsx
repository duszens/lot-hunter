import { useMemo } from 'react';
import type { WeekendCell, WeekendGrid } from '../lib/api';
import { flagEmoji, money, pct } from '../lib/format';
import { holidayName } from '../../../shared/holidays';
import { addDays } from '../../../shared/dates';

const short = (s: string) => `${Number(s.slice(8))}.${s.slice(5, 7)}`;

/**
 * Kalendarz weekendów: wiersze to kierunki, kolumny kolejne weekendy, w komórce najtańszy wyjazd
 * (wylot czw–sob, powrót nd–pn). Im bardziej zielone tło, tym większy rabat.
 */
export function WeekendGridView({
  grid,
  onPick,
}: {
  grid: WeekendGrid | null;
  onPick: (dest: string, cell: WeekendCell) => void;
}) {
  const months = useMemo(() => {
    if (!grid) return [];
    const out: { label: string; span: number }[] = [];
    for (const f of grid.weekends) {
      const label = new Intl.DateTimeFormat('pl-PL', { month: 'short', timeZone: 'UTC' }).format(new Date(`${f}T12:00:00Z`)).replace('.', '');
      if (out.at(-1)?.label === label) out.at(-1)!.span++;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [grid]);

  if (!grid) return <div className="size-full animate-pulse rounded-xl bg-panel" />;
  if (!grid.rows.length) return <p className="p-4 text-ink-2">Brak lotów weekendowych przy tych filtrach.</p>;

  return (
    <div className="size-full overflow-auto rounded-xl border border-line bg-[var(--sea)]">
      <table className="border-separate border-spacing-0 text-[13px]">
        <caption className="sr-only">Najtańsze wyjazdy weekendowe według kierunku i weekendu</caption>
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-20 bg-panel" />
            {months.map((m, i) => (
              <th key={i} colSpan={m.span} className="sticky top-0 z-10 border-b border-line bg-panel px-1 pt-1.5 text-left font-semibold capitalize text-ink-2">
                {m.label}
              </th>
            ))}
          </tr>
          <tr>
            <th className="sticky left-0 top-[26px] z-20 bg-panel px-2 py-1 text-left font-normal text-muted">piątek</th>
            {grid.weekends.map((f) => {
              const hol = [0, 1, 2, 3].map((k) => holidayName(addDays(f, k - 1))).find(Boolean);
              return (
                <th
                  key={f}
                  scope="col"
                  title={hol ?? undefined}
                  className={`sticky top-[26px] z-10 border-b border-line bg-panel px-1 py-1 text-center font-mono font-normal ${hol ? 'text-amber' : 'text-muted'}`}
                >
                  {short(f)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((r) => (
            <tr key={r.dest.code}>
              <th scope="row" className="sticky left-0 z-10 max-w-[9.5rem] truncate border-b border-line bg-panel px-2 py-1 text-left font-semibold text-ink">
                {r.dest.city} <span aria-hidden="true">{flagEmoji(r.dest.countryCode)}</span>
              </th>
              {r.cells.map((c, i) =>
                c ? (
                  <td key={i} className="border-b border-line p-0.5">
                    <button
                      type="button"
                      onClick={() => onPick(r.dest.code, c)}
                      title={`${r.dest.city}: ${c.out} – ${c.back}, ${money(c.price)}${c.discount > 0 ? `, ${pct(c.discount)} taniej niż zwykle` : ''}`}
                      className={`block w-full min-w-[3.4rem] rounded px-1 py-1 text-center font-mono tabular-nums hover:outline hover:outline-1 hover:outline-cyan ${
                        c.price === r.best ? 'font-bold text-ink' : 'text-ink-2'
                      }`}
                      style={{
                        background: c.discount > 0.1 ? `color-mix(in oklab, var(--green) ${Math.round(Math.min(c.discount, 0.7) * 50)}%, transparent)` : undefined,
                      }}
                    >
                      {Math.round(c.price)}
                    </button>
                  </td>
                ) : (
                  <td key={i} className="border-b border-line text-center text-muted">
                    ·
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
