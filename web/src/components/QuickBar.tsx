/**
 * Szybki start nad listą: „Opisz wyjazd” (zdanie → filtry, bez AI), „Ostatnia chwila” (wyloty w 7 dni)
 * i okazja dnia (wybierana przy skanie, ta sama przez cały dzień).
 */
import { useState } from 'react';
import { Search, Sparkles, Timer, X } from 'lucide-react';
import type { Filters as F, Meta } from '../lib/api';
import { parseTrip } from '../../../shared/nl-search';
import { todayPL } from '../../../shared/dates';
import { dayShort, flagEmoji, money, pct } from '../lib/format';

export function QuickBar({
  meta,
  filters,
  defaults,
  onChange,
  onOpenDeal,
}: {
  meta: Meta | null;
  filters: F;
  defaults: F;
  onChange: (f: F) => void;
  onOpenDeal: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [understood, setUnderstood] = useState<string[] | null>(null);
  const dod = meta?.dealOfDay;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !meta) return;
    const { patch, understood } = parseTrip(text, { today: todayPL(), destinations: meta.destinations, countries: meta.countries });
    setUnderstood(understood);
    if (!understood.length) return;
    // jasno określone życzenia (cena, kierunek, budżet, termin): pokazujemy wszystkie pasujące, nie tylko z dużym rabatem
    const showAll = patch.maxPrice != null || patch.budget != null || patch.dest || patch.soon || patch.month;
    onChange({
      ...defaults,
      origins: patch.origins ?? filters.origins,
      tripType: patch.tripType ?? defaults.tripType,
      month: patch.month ?? '',
      minNights: patch.minNights ?? defaults.minNights,
      maxNights: patch.maxNights ?? defaults.maxNights,
      maxPrice: patch.maxPrice ?? null,
      budget: patch.budget ?? null,
      minTemp: patch.minTemp ?? null,
      minSea: patch.minSea ?? null,
      maxLeave: patch.maxLeave ?? null,
      weekendOnly: patch.weekendOnly ?? false,
      countries: patch.countries ?? [],
      dest: patch.dest ?? '',
      soon: patch.soon ?? false,
      maxFlight: patch.maxFlight ?? null,
      sort: patch.sort ?? (patch.budget ? 'full' : patch.maxPrice ? 'price' : 'score'),
      minDiscount: showAll ? -100 : defaults.minDiscount,
    });
    requestAnimationFrame(() => document.getElementById('list-title')?.scrollIntoView({ block: 'start' }));
  };

  return (
    <div className="space-y-2.5">
      <form onSubmit={submit} className="flex gap-2" role="search">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Opisz wyjazd</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Opisz wyjazd: ciepło w lutym do 500 zł, 4 dni z Katowic"
            className="h-9 w-full rounded-lg border border-line bg-panel-2 pl-8 pr-2 text-[15px] text-ink placeholder:text-muted focus:border-cyan"
          />
        </label>
        <button type="submit" className="h-9 shrink-0 rounded-lg border border-cyan px-3 text-[14px] font-bold text-cyan hover:bg-cyan/10">
          Szukaj
        </button>
      </form>
      {understood && (
        <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted" aria-live="polite">
          {understood.length ? (
            <>
              Rozumiem:
              {understood.map((u) => (
                <span key={u} className="rounded-full border border-line-2 px-2 py-0.5 text-ink-2">
                  {u}
                </span>
              ))}
            </>
          ) : (
            'Nie rozpoznałem — wpisz np. miesiąc, liczbę dni, kwotę, kraj, miasto, „ciepło”, „plaża” albo „bez urlopu”.'
          )}
          <button type="button" onClick={() => setUnderstood(null)} className="text-muted hover:text-ink" aria-label="Ukryj">
            <X size={13} aria-hidden="true" />
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-stretch gap-2">
        <button
          type="button"
          aria-pressed={Boolean(filters.soon)}
          onClick={() =>
            onChange(
              filters.soon
                ? { ...filters, soon: false }
                : { ...filters, soon: true, month: '', period: '', out: '', back: '', minNights: 1, maxNights: 7, sort: 'price' },
            )
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[14px] font-semibold ${
            filters.soon ? 'border-cyan-dim bg-cyan/10 text-ink' : 'border-line text-ink-2 hover:border-line-2 hover:text-ink'
          }`}
          title="Wyloty od jutra przez 7 dni, wszystkie ceny, z hotelem na już"
        >
          <Timer size={15} className={filters.soon ? 'text-cyan' : ''} aria-hidden="true" />
          Ostatnia chwila
        </button>
        {dod && (
          <button
            type="button"
            onClick={() => onOpenDeal(dod.id)}
            className="inline-flex min-w-[17rem] flex-1 items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-left text-[14px] hover:border-cyan"
            title="Najlepsza okazja dzisiaj (wybierana raz dziennie)"
          >
            <Sparkles size={15} className="shrink-0 text-amber" aria-hidden="true" />
            <span className="min-w-0 truncate">
              <span className="font-semibold text-ink-2">Okazja dnia:</span>{' '}
              <span className="font-bold text-ink">
                {dod.city} {flagEmoji(dod.countryCode)}
              </span>{' '}
              <span className="font-bold tabular-nums text-ink">{money(dod.price)}</span>{' '}
              <span className="font-semibold text-green">−{pct(dod.discount)}</span>{' '}
              <span className="text-muted">
                {dayShort(dod.out)}
                {dod.back && `–${dayShort(dod.back)}`}, z {dod.origin}
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
