/**
 * „Od Twojej ostatniej wizyty”: nowe kierunki z okazjami i okazje, które potaniały — porównanie z listą
 * zapamiętaną w przeglądarce przy poprzedniej wizycie (te same filtry). Bez serwera i bez konta.
 */
import { useEffect, useRef, useState } from 'react';
import { History, TrendingDown, X } from 'lucide-react';
import type { Deal, Filters } from '../lib/api';
import { ago, flagEmoji, money } from '../lib/format';

const KEY = 'lot-hunter:visit';
type Snap = { at: string; best: Record<string, number> };
type Store = Record<string, Snap>;

/** Klucz filtrów: porównujemy tylko listy przy tych samych ustawieniach. */
const sigOf = (f: Filters) =>
  JSON.stringify([f.origins, f.tripType, f.minNights, f.maxNights, f.month, f.period, f.countries, f.dest, f.maxPrice, f.weekendOnly, f.minDiscount, f.soon ?? false]);

function load(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export interface VisitChange {
  deal: Deal;
  kind: 'new' | 'cheaper';
  delta: number;
}

export function SinceLastVisit({ deals, filters, loaded, onOpen }: { deals: Deal[]; filters: Filters; loaded: boolean; onOpen: (d: Deal) => void }) {
  const done = useRef(false);
  const [state, setState] = useState<{ since: string; changes: VisitChange[] } | null>(null);

  useEffect(() => {
    // tylko przy pierwszym wczytaniu listy w tej wizycie
    if (!loaded || done.current || !deals.length) return;
    done.current = true;
    const sig = sigOf(filters);
    const store = load();
    const prev = store[sig];
    const best: Record<string, number> = {};
    const byDest = new Map<string, Deal>();
    for (const d of deals) {
      const k = d.destination.code;
      if (best[k] == null || d.price < best[k]) {
        best[k] = Math.round(d.price);
        byDest.set(k, d);
      }
    }
    if (prev && Date.now() - Date.parse(prev.at) > 30 * 60_000) {
      const changes: VisitChange[] = [];
      for (const [k, d] of byDest) {
        const p = prev.best[k];
        if (p == null) changes.push({ deal: d, kind: 'new', delta: 0 });
        else if (best[k] <= p - 10) changes.push({ deal: d, kind: 'cheaper', delta: p - best[k] });
      }
      changes.sort((a, b) => b.delta - a.delta || b.deal.score - a.deal.score);
      if (changes.length) setState({ since: prev.at, changes });
    }
    // zapis tej wizyty (najwyżej 6 zestawów filtrów)
    if (!prev || Date.now() - Date.parse(prev.at) > 30 * 60_000) {
      const next: Store = { ...store, [sig]: { at: new Date().toISOString(), best } };
      const keys = Object.keys(next).sort((a, b) => next[b].at.localeCompare(next[a].at)).slice(0, 6);
      try {
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, next[k]]))));
      } catch {
        // bez zapisu
      }
    }
  }, [loaded, deals, filters]);

  if (!state) return null;
  const nNew = state.changes.filter((c) => c.kind === 'new').length;
  const nCheap = state.changes.length - nNew;
  return (
    <div className="rounded-lg border border-cyan-dim bg-cyan/5 p-3" aria-label="Zmiany od ostatniej wizyty">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          <History size={15} className="text-cyan" aria-hidden="true" />
          Od Twojej ostatniej wizyty ({ago(state.since)}):{' '}
          <span className="font-normal text-ink-2">
            {[nNew ? `${nNew} ${nNew === 1 ? 'nowy kierunek' : 'nowe kierunki'}` : '', nCheap ? `${nCheap} potaniało` : ''].filter(Boolean).join(', ')}
          </span>
        </p>
        <button type="button" onClick={() => setState(null)} className="text-muted hover:text-ink" aria-label="Zamknij">
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {state.changes.slice(0, 8).map(({ deal: d, kind, delta }) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => onOpen(d)}
              className="flex items-center gap-1.5 rounded-lg border border-line-2 bg-panel-2 px-2.5 py-1 text-[13px] hover:border-cyan"
            >
              <span className="font-bold text-ink">
                {d.destination.city} {flagEmoji(d.destination.countryCode)}
              </span>
              <span className="tabular-nums text-ink-2">{money(d.price)}</span>
              {kind === 'cheaper' ? (
                <span className="inline-flex items-center gap-0.5 font-semibold text-amber">
                  <TrendingDown size={12} aria-hidden="true" />−{money(delta)}
                </span>
              ) : (
                <span className="font-semibold text-cyan">nowe</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
