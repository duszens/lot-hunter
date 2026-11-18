import { CalendarDays, X } from 'lucide-react';
import type { LongWeekend } from '../lib/api';

const day = (s: string) =>
  new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${s}T12:00:00Z`));
const range = (w: LongWeekend) =>
  w.start.slice(5, 7) === w.end.slice(5, 7) ? `${Number(w.start.slice(8))}–${day(w.end)}` : `${day(w.start)} – ${day(w.end)}`;
export const leaveLabel = (n: number) => (n === 0 ? 'bez urlopu' : n === 1 ? '1 dzień urlopu' : `${n} dni urlopu`);

/** Długie weekendy: ile dni wolnego za ile dni urlopu; kliknięcie pokazuje wyjazdy dokładnie w tym okresie. */
export function LongWeekends({
  periods,
  value,
  onChange,
}: {
  periods: LongWeekend[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (!periods.length) return null;
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted">
        <CalendarDays size={13} aria-hidden="true" />
        Długie weekendy: dni wolnego za dni urlopu
      </p>
      <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-5 sm:px-5" role="radiogroup" aria-label="Długie weekendy">
        {periods.map((w) => {
          const on = value === w.id;
          return (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on ? '' : w.id)}
              className={`flex shrink-0 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                on ? 'border-cyan bg-cyan/10' : 'border-line bg-panel-2 hover:border-line-2'
              }`}
            >
              <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                {w.name}
                {on && <X size={13} className="text-cyan" aria-label="wyłącz" />}
              </span>
              <span className="text-[12px] text-ink-2">
                {range(w)} · <span className="font-semibold text-ink">{w.days} dni</span> {leaveLabel(w.leave)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
