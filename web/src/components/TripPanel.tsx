import { useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import type { GeoAirport } from '../lib/api';
import { BAG_OPTIONS, HOME_CITIES, SPEND_OPTIONS, transfers, type TripPrefs } from '../lib/trip';
import { money } from '../lib/format';
import { HOME_ACCESS } from '../../../shared/home-access';
import { Bus, Car, ParkingSquare, TrainFront } from 'lucide-react';

const MODE_ICON = { train: TrainFront, bus: Bus, taxi: Car };

/** Dojazd na KTW i KRK komunikacją, taksówką i parkingi — do porównania z kosztem auta. */
export function AirportAccess({ codes }: { codes: string[] }) {
  if (!codes.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {codes.map((c) => {
        const a = HOME_ACCESS[c];
        return (
          <div key={c} className="rounded-lg border border-line p-2.5 text-[13px]">
            <p className="font-semibold text-ink">
              Na lotnisko <span className="font-mono">{c}</span>
            </p>
            <ul className="mt-1 space-y-1 text-ink-2">
              {a.options.map((o) => {
                const Icon = MODE_ICON[o.mode];
                return (
                  <li key={o.name} className="flex gap-1.5">
                    <Icon size={13} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                    <span>
                      <span className="text-ink">{o.name}</span> z: {o.from} — ok. {o.minutes} min, {o.price}
                      {o.note && <span className="text-muted"> ({o.note})</span>}
                    </span>
                  </li>
                );
              })}
              <li className="flex gap-1.5">
                <ParkingSquare size={13} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                <span>Parking: {a.parking.text}</span>
              </li>
            </ul>
          </div>
        );
      })}
    </div>
  );
}

const selectCls =
  'h-9 rounded-lg border border-line bg-panel-2 px-2.5 text-[15px] font-semibold text-ink hover:border-line-2 focus:border-cyan';

const peopleLabel = (n: number) => (n === 1 ? '1 osoba' : `${n} osoby`);

/** „Twój wyjazd”: osoby, bagaż i dojazd — z nich liczony jest pełny koszt na osobę. */
export function TripPanel({
  prefs,
  onChange,
  origins,
}: {
  prefs: TripPrefs;
  onChange: (p: TripPrefs) => void;
  origins: GeoAirport[];
}) {
  const [open, setOpen] = useState(false);
  const t = transfers(prefs, origins);
  const bag = BAG_OPTIONS.find((b) => b.id === prefs.bag)!;
  const home = HOME_CITIES.find((c) => c.id === prefs.home);
  const spend = SPEND_OPTIONS.find((o) => o.id === prefs.spend) ?? SPEND_OPTIONS[0];
  const summary = [
    peopleLabel(prefs.people),
    bag.id === 'none' ? 'bez bagażu' : bag.label,
    home ? `dojazd z: ${home.name}${prefs.car ? ' + parking' : ''}` : prefs.home === 'custom' ? 'własny koszt dojazdu' : 'bez dojazdu',
    ...(spend.cost ? [`na miejscu ${spend.cost} zł/dzień`] : []),
  ].join(' · ');

  return (
    <div className="rounded-lg border border-line bg-bg/40">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] text-ink-2 hover:text-ink"
      >
        <Users size={15} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="font-semibold text-ink">Twój wyjazd:</span>
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-y-3 border-t border-line px-3 pb-3 pt-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">Osoby</span>
              <select
                className={selectCls}
                value={prefs.people}
                onChange={(e) => onChange({ ...prefs, people: Number(e.target.value) })}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {peopleLabel(n)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">Bagaż na osobę</span>
              <select
                className={selectCls}
                value={prefs.bag}
                onChange={(e) => onChange({ ...prefs, bag: e.target.value as TripPrefs['bag'] })}
              >
                {BAG_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">Skąd jedziesz na lotnisko</span>
              <select className={selectCls} value={prefs.home} onChange={(e) => onChange({ ...prefs, home: e.target.value })}>
                <option value="">nie liczę dojazdu</option>
                {HOME_CITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="custom">wpiszę własny koszt</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">Wydatki na miejscu (jedzenie, transport)</span>
              <select
                className={selectCls}
                value={prefs.spend}
                onChange={(e) => onChange({ ...prefs, spend: e.target.value as TripPrefs['spend'] })}
              >
                {SPEND_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {prefs.home && prefs.home !== 'custom' && (
            <label className="flex items-center gap-2 text-[14px] text-ink-2">
              <input type="checkbox" className="size-4 accent-[var(--cyan)]" checked={Boolean(prefs.car)} onChange={(e) => onChange({ ...prefs, car: e.target.checked })} />
              Jadę autem i zostawiam je na parkingu przy lotnisku (koszt za czas wyjazdu, dzielony na osoby)
            </label>
          )}
          {prefs.home === 'custom' ? (
            <div className="flex flex-wrap gap-3">
              {origins.map((o) => (
                <label key={o.code} className="flex flex-col gap-1">
                  <span className="text-[13px] text-muted">Dojazd na {o.code} w jedną stronę (zł/os.)</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    inputMode="numeric"
                    className={`${selectCls} w-28`}
                    value={prefs.custom[o.code] ?? 0}
                    onChange={(e) => onChange({ ...prefs, custom: { ...prefs.custom, [o.code]: Math.max(0, Number(e.target.value) || 0) } })}
                  />
                </label>
              ))}
            </div>
          ) : home ? (
            <p className="text-[13px] text-muted">
              {prefs.car ? 'Dojazd autem, w jedną stronę na osobę (szacunek, parking liczony osobno):' : 'Dojazd, w jedną stronę na osobę (szacunek):'}{' '}
              {origins.map((o, i) => (
                <span key={o.code}>
                  {i > 0 && ', '}
                  <span className="font-mono text-ink-2">{o.code}</span> ok. {money(t[o.code]?.cost ?? 0)}
                  {t[o.code]?.minutes ? `, ${Math.floor(t[o.code].minutes! / 60) ? `${Math.floor(t[o.code].minutes! / 60)} h ` : ''}${t[o.code].minutes! % 60} min` : ''}
                </span>
              ))}
              . Wybór lotniska powrotu uwzględnia ten koszt.
            </p>
          ) : null}
          <AirportAccess codes={origins.filter((o) => HOME_ACCESS[o.code]).map((o) => o.code)} />
          <p className="text-[13px] text-muted">
            Bagaż liczymy dla każdego lotu osobno: drożej na dłuższych trasach i w szczycie sezonu (lipiec, sierpień, święta),
            przy zakupie razem z biletem. Ceny bagażu i dojazdu są orientacyjne. Pokoje 2-osobowe: przy 1 osobie liczymy cały pokój, przy 3 osobach dwa
            pokoje. Wydatki na miejscu to kwota, która wystarczyłaby na dzień w Polsce, przeliczona według poziomu cen w
            kraju (Eurostat, Bank Światowy): w Norwegii prawie dwa razy więcej, w Turcji o jedną trzecią mniej.
          </p>
        </div>
      )}
    </div>
  );
}
