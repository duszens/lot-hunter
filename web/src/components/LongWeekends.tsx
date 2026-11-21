import { useState } from 'react';
import { CalendarDays, ChevronDown, School, X } from 'lucide-react';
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
  const [all, setAll] = useState(false);
  const school = periods.filter((w) => w.school);
  const weekends = periods.filter((w) => !w.school);
  return (
    <div className="space-y-3">
      {weekends.length > 0 && <WeekendTiles periods={weekends} value={value} onChange={onChange} all={all} setAll={setAll} />}
      {school.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted">
            <School size={13} aria-hidden="true" />
            Ferie i przerwy szkolne 2026/2027: wyjazdy w czasie wolnym od szkoły
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2" role="radiogroup" aria-label="Ferie i przerwy szkolne">
            {school.map((w) => {
              const on = value === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange(on ? '' : w.id)}
                  title={w.region ? `Województwa: ${w.region}` : undefined}
                  className={`flex min-w-0 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                    on ? 'border-cyan bg-cyan/10' : 'border-line bg-panel-2 hover:border-line-2'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1.5 text-[14px] font-semibold text-ink">
                    {w.name.split(':')[0]}
                    {on && <X size={13} className="shrink-0 text-cyan" aria-label="wyłącz" />}
                  </span>
                  {w.region && <span className="w-full truncate text-[12px] font-semibold leading-snug text-amber">{w.region.split(',').slice(0, 2).join(',')}{w.region.split(',').length > 2 ? '…' : ''}</span>}
                  <span className="text-[12px] leading-snug text-ink-2">{range(w)}</span>
                  <span className="text-[12px] leading-snug text-ink-2">
                    <span className="font-semibold text-ink">{w.days} dni</span> · rodzice: {leaveLabel(w.leave)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function WeekendTiles({
  periods,
  value,
  onChange,
  all,
  setAll,
}: {
  periods: LongWeekend[];
  value: string;
  onChange: (id: string) => void;
  all: boolean;
  setAll: (v: boolean) => void;
}) {
  // najpierw kilka najbliższych; wybrany okres zawsze widoczny
  const LIMIT = 6;
  const sel = periods.findIndex((w) => w.id === value);
  const shown = all || periods.length <= LIMIT + 1 ? periods : periods.filter((_, i) => i < LIMIT || i === sel);
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted">
        <CalendarDays size={13} aria-hidden="true" />
        Długie weekendy: dni wolnego za dni urlopu
      </p>
      {/* kafelki zawijają się do kolejnych wierszy — każdy mieści się w całości w panelu */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2" role="radiogroup" aria-label="Długie weekendy">
        {shown.map((w) => {
          const on = value === w.id;
          return (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on ? '' : w.id)}
              className={`flex min-w-0 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                on ? 'border-cyan bg-cyan/10' : 'border-line bg-panel-2 hover:border-line-2'
              }`}
            >
              <span className="flex w-full items-center justify-between gap-1.5 text-[14px] font-semibold text-ink">
                {w.name}
                {on && <X size={13} className="shrink-0 text-cyan" aria-label="wyłącz" />}
              </span>
              <span className="text-[12px] leading-snug text-ink-2">{range(w)}</span>
              <span className="text-[12px] leading-snug text-ink-2">
                <span className="font-semibold text-ink">{w.days} dni</span> · {leaveLabel(w.leave)}
              </span>
            </button>
          );
        })}
      </div>
      {periods.length > LIMIT + 1 && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          aria-expanded={all}
          className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-cyan"
        >
          {all ? 'Pokaż mniej' : `Pokaż wszystkie (${periods.length})`}
          <ChevronDown size={14} className={all ? 'rotate-180' : ''} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}