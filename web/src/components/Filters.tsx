import { useState, type ReactNode } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { Filters as F, Meta } from '../lib/api';
import { money, monthLabel } from '../lib/format';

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

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);

export function Filters({
  meta,
  value,
  onChange,
  transfers,
  onReset,
}: {
  meta: Meta | null;
  value: F;
  onChange: (f: F) => void;
  /** Przywraca domyślne filtry (null = filtry już są domyślne, przycisk ukryty). */
  onReset: (() => void) | null;
  /** Szacunek dojazdu na lotniska z miasta wybranego w „Twój wyjazd” (pusty = nie wybrano). */
  transfers: Record<string, { cost: number; minutes: number | null }>;
}) {
  const [more, setMore] = useState(false);
  const extras = meta?.origins.filter((o) => o.extra) ?? [];
  // dojazd na KTW/KRK jest policzony tylko, gdy wybrano miasto w „Twój wyjazd”
  const homeSet = meta?.origins.some((o) => !o.extra && transfers[o.code]) ?? false;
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
    value.minSea != null,
    value.minDaylight != null,
    value.maxFlight != null,
    value.origins.some((o) => extras.some((e) => e.code === o)),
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
              // na wąskim ekranie krótsze nazwy, żeby cztery opcje zmieściły się w jednym rzędzie
              { value: 'return', label: <><span className="sm:hidden">Powrót</span><span className="hidden sm:inline">Tam i z powrotem</span></> },
              {
                value: 'openjaw',
                label: (
                  <span title="Przylot do jednego miasta, powrót z innego">
                    <span className="sm:hidden">Objazd</span>
                    <span className="hidden sm:inline">Objazdówka</span>
                  </span>
                ),
              },
              { value: 'oneway', label: <><span className="sm:hidden">1 strona</span><span className="hidden sm:inline">W jedną stronę</span></> },
              {
                value: 'connect',
                label: (
                  <span title="Kierunki bez lotu bezpośredniego: dwa osobne bilety Ryanair z przesiadką w Alicante, Charleroi lub Bergamo">
                    <span className="sm:hidden">Przesiadka</span>
                    <span className="hidden sm:inline">Z przesiadką</span>
                  </span>
                ),
              },
            ]}
          />
        </Field>

        {roundTrip && (!value.period || value.period.startsWith("szk:")) && !value.out && (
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
          <select
            className={selectCls}
            value={value.out ? 'custom' : value.month}
            onChange={(e) => {
              if (e.target.value === 'custom') {
                const d = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
                const b = new Date(Date.now() + 17 * 864e5).toISOString().slice(0, 10);
                onChange({ ...value, month: '', out: d, back: value.tripType === 'oneway' ? '' : b, flex: 1, sort: 'full' });
              } else onChange({ ...value, month: e.target.value, out: '', back: '', flex: 0, sort: value.sort === 'full' && value.out ? 'score' : value.sort });
            }}
          >
            <option value="">dowolny termin</option>
            <option value="custom">moje daty…</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </Field>
        )}

        {value.out && !value.period && (
          <Field label={roundTrip ? 'Wylot i powrót' : 'Wylot'}>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Dzień wylotu"
                value={value.out}
                onChange={(e) => e.target.value && onChange({ ...value, out: e.target.value, back: value.back && value.back <= e.target.value ? '' : value.back })}
                className={`${selectCls} w-[9.5rem]`}
              />
              {roundTrip && (
                <>
                  <span className="text-muted">–</span>
                  <input
                    type="date"
                    aria-label="Dzień powrotu"
                    min={value.out}
                    value={value.back ?? ''}
                    onChange={(e) => set('back', e.target.value)}
                    className={`${selectCls} w-[9.5rem]`}
                  />
                </>
              )}
              <select className={selectCls} aria-label="Elastyczność dat" value={value.flex ?? 0} onChange={(e) => set('flex', Number(e.target.value))}>
                <option value={0}>dokładnie</option>
                <option value={1}>± 1 dzień</option>
                <option value={2}>± 2 dni</option>
                <option value={3}>± 3 dni</option>
              </select>
            </div>
          </Field>
        )}

        {!value.period && !value.out && (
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

        <Field label="Budżet na osobę">
          <select
            className={`${selectCls} ${value.budget ? 'border-cyan-dim' : ''}`}
            value={value.budget ?? ''}
            title="Wszystko w cenie: loty, bagaż i dojazd z „Twój wyjazd”, nocleg i wydatki na miejscu"
            onChange={(e) => {
              const budget = e.target.value ? Number(e.target.value) : null;
              // budżet: najpierw najtańsze w całości; bez budżetu wracamy do najlepszych okazji
              onChange({ ...value, budget, sort: budget ? 'full' : value.sort === 'full' ? 'score' : value.sort });
            }}
          >
            <option value="">bez limitu</option>
            {[400, 600, 800, 1000, 1500, 2000, 3000].map((b) => (
              <option key={b} value={b}>
                do {money(b)}, wszystko w cenie
              </option>
            ))}
          </select>
        </Field>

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

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            title="Przywraca domyślne ustawienia wszystkich filtrów (Twój wyjazd zostaje bez zmian)"
            className="flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-[15px] font-semibold text-ink-2 hover:border-amber hover:text-ink"
          >
            <RotateCcw size={15} aria-hidden="true" />
            Wyczyść filtry
          </button>
        )}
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
          <Field label={value.budget ? 'Taniej niż zwykle o (przy budżecie: wszystkie)' : 'Taniej niż zwykle o'}>
            <select
              className={selectCls}
              value={value.minDiscount}
              disabled={Boolean(value.budget)}
              onChange={(e) => set('minDiscount', Number(e.target.value))}
            >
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
          <Field label="Długość lotu">
            <select
              className={selectCls}
              value={value.maxFlight ?? ''}
              onChange={(e) => set('maxFlight', e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">dowolna</option>
              {[90, 120, 150, 180, 240].map((m) => (
                <option key={m} value={m}>
                  do {m % 60 ? `${Math.floor(m / 60)},5` : m / 60} h
                </option>
              ))}
            </select>
          </Field>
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
          <Field label="Woda w morzu">
            <select
              className={selectCls}
              value={value.minSea ?? ''}
              onChange={(e) => set('minSea', e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">dowolna</option>
              {[18, 21, 24].map((t) => (
                <option key={t} value={t}>
                  od {t}°C{t >= 21 ? ', do kąpieli' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Długość dnia">
            <select
              className={selectCls}
              value={value.minDaylight ?? ''}
              onChange={(e) => set('minDaylight', e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">dowolna</option>
              {[9, 10, 11, 12].map((h) => (
                <option key={h} value={h}>
                  od {h} h słońca nad horyzontem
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
              Powrót na inne lotnisko
            </label>
          )}
          {extras.length > 0 && [
            { title: 'Też z okolicznych lotnisk (z kosztem dojazdu)', list: extras.filter((o) => !o.far) },
            { title: 'Dalej, pociągiem: więcej tanich lotów (z kosztem pociągu i dojazdu na lotnisko)', list: extras.filter((o) => o.far) },
          ].filter((g) => g.list.length).map((g) => (
            <div key={g.title} className="flex w-full flex-col gap-1.5">
              <span className="text-[13px] text-muted">{g.title}</span>
              <div className="flex flex-wrap gap-2">
                {g.list.map((o) => {
                  const on = value.origins.includes(o.code);
                  const t = transfers[o.code];
                  return (
                    <button
                      key={o.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set('origins', on ? value.origins.filter((x) => x !== o.code) : [...value.origins, o.code])
                      }
                      className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-[15px] font-semibold transition-colors ${
                        on ? 'border-cyan-dim bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'
                      }`}
                    >
                      {o.city} <span className="font-mono text-[13px] text-muted">{o.code}</span>
                      {t && (
                        <span className="text-[13px] font-normal text-muted">
                          dojazd ok. {money(t.cost)}
                          {t.minutes ? `, ${duration(t.minutes)}` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {!homeSet && !g.list[0].far && (
                <span className="text-[13px] text-muted">
                  Dojazd na te lotniska liczymy z Katowic. Inne miasto wybierzesz w „Twój wyjazd”.
                </span>
              )}
              {g.list[0].far && (
                <span className="text-[13px] text-muted">
                  Pociąg z Krakowa albo Katowic (najtańszy bilet kupiony wcześniej) i przejazd z dworca na lotnisko, w obie strony
                  liczony osobno. Rozkład sprawdź przed zakupem.
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
