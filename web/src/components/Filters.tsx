import { useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Filters as F, Meta } from '../lib/api';
import { monthLabel } from '../lib/format';

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-bg p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`whitespace-nowrap rounded-md px-3 py-1 text-[15px] font-semibold transition-colors ${
            value === o.value ? 'bg-panel-3 text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const selectCls =
  'h-9 rounded-lg border border-line bg-panel-2 px-2.5 text-[15px] font-semibold text-ink hover:border-line-2 focus:border-cyan';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[13px] text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Filters({ meta, value, onChange }: { meta: Meta | null; value: F; onChange: (f: F) => void }) {
  const [more, setMore] = useState(false);
  const set = <K extends keyof F>(k: K, v: F[K]) => onChange({ ...value, [k]: v });

  const months: string[] = [];
  const now = new Date();
  const span = Math.ceil((meta?.horizonDays ?? 180) / 30);
  for (let i = 0; i <= span; i++) {
    months.push(new Date(Date.UTC(now.getFullYear(), now.getMonth() + i, 1)).toISOString().slice(0, 7));
  }

  const extraActive = [
    value.countries.length > 0,
    value.maxPrice != null,
    value.minDiscount !== 25,
    !value.mixAirports,
    value.maxLeave != null,
    value.minTemp != null,
  ].filter(Boolean).length;
  const roundTrip = value.tripType !== 'oneway';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <Field label="Podróż">
          <Segmented
            label="Rodzaj podróży"
            value={value.tripType}
            onChange={(v) => set('tripType', v)}
            options={[
              { value: 'return', label: 'Tam i z powrotem' },
              { value: 'openjaw', label: <span title="Przylot do jednego miasta, powrót z innego">Objazdówka</span> },
              { value: 'oneway', label: 'W jedną stronę' },
            ]}
          />
        </Field>

        {roundTrip && !value.period && (
          <Field label="Liczba nocy">
            <div className="flex items-center gap-1.5">
              <select
                className={selectCls}
                aria-label="Najkrótszy pobyt"
                value={value.minNights}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  onChange({ ...value, minNights: n, maxNights: Math.max(n, value.maxNights) });
                }}
              >
                {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="text-muted">do</span>
              <select
                className={selectCls}
                aria-label="Najdłuższy pobyt"
                value={value.maxNights}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  onChange({ ...value, maxNights: n, minNights: Math.min(n, value.minNights) });
                }}
              >
                {Array.from({ length: 21 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </Field>
        )}

        {!value.period && (
        <Field label="Kiedy">
          <select className={selectCls} value={value.month} onChange={(e) => set('month', e.target.value)}>
            <option value="">dowolny termin</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </Field>
        )}

        {!value.period && (
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel-2 px-3 text-[15px] font-semibold text-ink-2 hover:border-line-2 has-[:checked]:border-cyan-dim has-[:checked]:text-ink">
          <input
            type="checkbox"
            className="size-4 accent-[var(--cyan)]"
            checked={value.weekendOnly}
            onChange={(e) => set('weekendOnly', e.target.checked)}
          />
          Weekendy
        </label>
        )}

        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-[15px] font-semibold transition-colors ${
            more || extraActive ? 'border-cyan-dim text-ink' : 'border-line text-ink-2 hover:border-line-2 hover:text-ink'
          }`}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          Więcej
          {extraActive > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-cyan text-xs font-bold text-bg">{extraActive}</span>
          )}
        </button>
      </div>

      {more && (
        <div className="flex flex-wrap items-end gap-x-3 gap-y-3 border-t border-line pt-3">
          <Field label="Kraj">
            <select
              className={selectCls}
              value={value.countries[0] ?? ''}
              onChange={(e) => set('countries', e.target.value ? [e.target.value] : [])}
            >
              <option value="">wszystkie</option>
              {meta?.countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cena do">
            <select
              className={selectCls}
              value={value.maxPrice ?? ''}
              onChange={(e) => set('maxPrice', e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">bez limitu</option>
              {[150, 200, 300, 400, 500, 700, 1000].map((p) => (
                <option key={p} value={p}>
                  {p} zł
                </option>
              ))}
            </select>
          </Field>
          <Field label="Taniej niż zwykle o">
            <select className={selectCls} value={value.minDiscount} onChange={(e) => set('minDiscount', Number(e.target.value))}>
              <option value={-100}>wszystkie ceny</option>
              {[0, 15, 25, 35, 45, 55].map((p) => (
                <option key={p} value={p}>
                  {p === 0 ? 'nie drożej niż zwykle' : `co najmniej ${p}%`}
                </option>
              ))}
            </select>
          </Field>
          {roundTrip && (
            <Field label="Dni urlopu">
              <select
                className={selectCls}
                value={value.maxLeave ?? ''}
                onChange={(e) => set('maxLeave', e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">bez znaczenia</option>
                <option value={0}>bez urlopu</option>
                {[1, 2, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    najwyżej {n}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Pogoda na miejscu">
            <select
              className={selectCls}
              value={value.minTemp ?? ''}
              onChange={(e) => set('minTemp', e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">dowolna</option>
              {[15, 20, 25].map((t) => (
                <option key={t} value={t}>
                  ciepło, od {t}°C
                </option>
              ))}
            </select>
          </Field>
          {roundTrip && value.origins.length > 1 && (
            <label className="flex h-9 items-center gap-2 text-[15px] text-ink-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--cyan)]"
                checked={value.mixAirports}
                onChange={(e) => set('mixAirports', e.target.checked)}
              />
              Powrót na drugie lotnisko
            </label>
          )}
        </div>
      )}
    </div>
  );
}
