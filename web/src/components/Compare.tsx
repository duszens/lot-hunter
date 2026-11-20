/**
 * Porównanie do 3 wyjazdów obok siebie: koszt, czas na miejscu, urlop, pogoda, morze, ceny na miejscu, CO₂, atrakcje.
 * Wybór trzymany w sessionStorage (na czas wizyty).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Columns3, Route, X } from 'lucide-react';
import type { Deal } from '../lib/api';
import { dayShort, flagEmoji, money, nightsLabel, pct } from '../lib/format';
import { newPlan, tripCo2, upsertPlan } from '../lib/plans';
import { loadGuides } from '../lib/sights';
import { COUNTRY_INFO } from '../../../shared/travel-info';
import { useTrip } from '../lib/trip';

const KEY = 'lot-hunter:compare';
const listeners = new Set<() => void>();
let cache: Deal[] | null = null;
const read = (): Deal[] => {
  if (cache) return cache;
  try {
    cache = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    cache = [];
  }
  return cache!;
};
const write = (list: Deal[]) => {
  cache = list;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // bez zapisu
  }
  listeners.forEach((l) => l());
};
export const useCompare = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => [],
  );
export const toggleCompare = (d: Deal) => {
  const list = read();
  write(list.some((x) => x.id === d.id) ? list.filter((x) => x.id !== d.id) : [...list, d].slice(-3));
};

export function CompareButton({ deal }: { deal: Deal }) {
  const on = useCompare().some((x) => x.id === deal.id);
  return (
    <button
      type="button"
      onClick={() => toggleCompare(deal)}
      aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[14px] font-semibold ${on ? 'border-cyan text-cyan' : 'border-line-2 text-ink-2 hover:border-cyan hover:text-ink'}`}
    >
      <Columns3 size={15} aria-hidden="true" />
      {on ? 'W porównaniu' : 'Porównaj'}
    </button>
  );
}

/** Pasek u dołu ekranu i okno z tabelą porównania. */
export function CompareDock() {
  const list = useCompare();
  const [open, setOpen] = useState(false);
  const [sights, setSights] = useState<Record<string, string[]>>({});
  const { prefs } = useTrip(undefined);
  useEffect(() => {
    if (!open) return;
    loadGuides().then((m) =>
      setSights(Object.fromEntries(list.map((d) => [d.id, m.guideFor(d.destination.code)?.sights.slice(0, 3).map((s) => s.name) ?? []]))),
    );
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open, list]);
  if (!list.length) return null;

  const cheapest = Math.min(...list.map((d) => d.cost?.total ?? d.price));
  const rows: { label: string; v: (d: Deal) => React.ReactNode }[] = [
    { label: 'Termin', v: (d) => <>{dayShort(d.outbound.date)}{d.inbound && <> – {dayShort(d.inbound.date)}</>}</> },
    { label: 'Noce', v: (d) => (d.nights != null ? nightsLabel(d.nights) : '—') },
    { label: 'Loty', v: (d) => <>{money(d.price)} <span className="text-green">−{pct(Math.max(0, d.discount))}</span></> },
    {
      label: 'Wszystko na osobę',
      v: (d) => <span className={`font-bold ${(d.cost?.total ?? d.price) === cheapest ? 'text-green' : 'text-ink'}`}>{money(d.cost?.total ?? d.price)}</span>,
    },
    { label: 'Nocleg', v: (d) => (d.hotel ? `${d.hotel.exact ? '' : 'ok. '}${money(d.cost?.hotel ?? d.hotel.stayTotal)}` : '—') },
    { label: 'Dni zwiedzania', v: (d) => (d.onSite ? d.onSite.days.toLocaleString('pl-PL', { maximumFractionDigits: 1 }) : '—') },
    { label: 'Za dzień na miejscu', v: (d) => (d.cost?.perDay != null ? money(d.cost.perDay) : '—') },
    { label: 'Dni urlopu', v: (d) => (d.leave ? String(d.leave.leave) : '—') },
    { label: 'Pogoda', v: (d) => (d.weather ? `${Math.round(d.weather.tmax)}°C, ${d.weather.rainDays} dni deszczu` : '—') },
    { label: 'Morze', v: (d) => (d.weather?.sea != null ? `${Math.round(d.weather.sea)}°C` : '—') },
    {
      label: 'Ceny na miejscu',
      v: (d) => (d.local?.priceLevel != null ? (d.local.priceLevel < 1 ? `${pct(1 - d.local.priceLevel)} taniej` : `${pct(d.local.priceLevel - 1)} drożej`) : '—'),
    },
    { label: 'Dokument', v: (d) => (COUNTRY_INFO[d.destination.countryCode]?.doc === 'passport' ? 'paszport' : 'dowód') },
    { label: 'CO₂ na osobę', v: (d) => (tripCo2(d) ? `${tripCo2(d)} kg` : '—') },
    { label: 'Warto zobaczyć', v: (d) => (sights[d.id]?.length ? sights[d.id].join(', ') : '—') },
  ];

  return (
    <>
      <div className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 print:hidden">
        <div className="flex items-center gap-2 rounded-xl border border-cyan-dim bg-panel-2/95 px-3 py-2 shadow-lg backdrop-blur">
          <Columns3 size={16} className="text-cyan" aria-hidden="true" />
          <span className="text-[14px] text-ink-2">
            {list.map((d) => d.destination.city).join(' · ')}
          </span>
          <button type="button" onClick={() => setOpen(true)} disabled={list.length < 2} className="rounded-lg bg-cyan px-3 py-1 text-[14px] font-bold text-bg disabled:opacity-50" title={list.length < 2 ? 'Dodaj co najmniej dwa wyjazdy' : undefined}>
            Porównaj ({list.length})
          </button>
          <button type="button" onClick={() => write([])} className="p-1 text-muted hover:text-amber" aria-label="Wyczyść porównanie">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-bg/80 p-3 backdrop-blur-sm sm:p-8" role="dialog" aria-modal="true" aria-label="Porównanie wyjazdów" onClick={() => setOpen(false)}>
          <div className="w-full max-w-5xl rounded-xl border border-line bg-panel" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[19px] font-bold text-ink">Porównanie wyjazdów</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-muted hover:text-ink" aria-label="Zamknij">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-[14px]">
                <thead>
                  <tr>
                    <th className="w-36" />
                    {list.map((d) => (
                      <th key={d.id} className="px-3 py-3 text-left align-top">
                        <span className="block text-[17px] font-bold text-ink">
                          {d.destination.city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>
                        </span>
                        <span className="font-mono text-[12px] font-normal text-muted">
                          {d.origin.code} → {d.destination.code}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-line">
                      <th className="px-3 py-2 text-left text-[13px] font-semibold text-muted">{r.label}</th>
                      {list.map((d) => (
                        <td key={d.id} className="px-3 py-2 text-ink-2">
                          {r.v(d)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-line">
                    <th />
                    {list.map((d) => (
                      <td key={d.id} className="px-3 py-3">
                        <span className="flex flex-wrap gap-2">
                          {d.inbound && (
                            <button
                              type="button"
                              onClick={() => {
                                const p = newPlan(d, prefs.people, prefs.bag);
                                upsertPlan(p);
                                location.href = `?planer=${p.id}`;
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan px-2.5 py-1 text-[13px] font-bold text-cyan"
                            >
                              <Route size={13} aria-hidden="true" /> Zaplanuj
                            </button>
                          )}
                          <button type="button" onClick={() => toggleCompare(d)} className="text-[13px] text-muted hover:text-amber">
                            usuń
                          </button>
                        </span>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
