/**
 * Pasek obserwowanych kierunków: najtańszy wyjazd tam i z powrotem i zmiana ceny od poprzedniej wizyty.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, Star, TrendingDown, TrendingUp, X } from 'lucide-react';
import { fetchCheapest, type Filters, type TripSettings } from '../lib/api';
import { getWatched, recordPrices, toggleWatch, useWatched } from '../lib/watch';
import { flagEmoji, money } from '../lib/format';
import { disableNotify, enableNotify, notifyEnabled, notifySupported, startTabChecks, syncWatchState } from '../lib/notify';

type Best = Record<string, { price: number; total: number | null; id: string; out: string } | null>;

export function WatchBar({ filters, trip, onPick }: { filters: Filters; trip: TripSettings | undefined; onPick: (code: string) => void }) {
  const watched = useWatched();
  const codes = useMemo(() => watched.map((w) => w.code).sort().join(','), [watched]);
  const [best, setBest] = useState<Best>({});
  // ceny z poprzedniej wizyty — zapamiętane przed zapisaniem nowych
  const baseline = useRef<Record<string, number | null>>(
    Object.fromEntries(getWatched().map((w) => [w.code, w.checked && Date.now() - Date.parse(w.checked) > 30 * 60_000 ? w.lastPrice : w.prevPrice])),
  );
  const origins = filters.origins.join(',');
  const [notify, setNotify] = useState(notifyEnabled);
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);

  // lista kierunków dla service workera (powiadomienia) i sprawdzanie, gdy karta jest w tle
  useEffect(() => {
    syncWatchState().catch(() => {});
    startTabChecks();
  }, [codes]);

  const toggleNotify = async () => {
    if (notify) {
      await disableNotify();
      setNotify(false);
      setNotifyMsg(null);
      return;
    }
    const r = await enableNotify();
    setNotify(r.ok);
    setNotifyMsg(
      !r.ok
        ? 'Przeglądarka nie zezwoliła na powiadomienia — możesz to zmienić w ustawieniach strony.'
        : r.background
          ? 'Gotowe: sprawdzamy ceny w tle co kilka godzin i powiadomimy o spadku o co najmniej 7%.'
          : 'Gotowe: powiadomimy o spadku ceny, gdy karta z Lot Hunter jest otwarta (w tle). Po zainstalowaniu strony jako aplikacji w Chrome lub Edge sprawdzamy też przy zamkniętej karcie.',
    );
  };

  useEffect(() => {
    if (!codes) return;
    let live = true;
    fetchCheapest(codes.split(','), filters, trip)
      .then((r: Best) => {
        if (!live) return;
        setBest(r);
        for (const c of Object.keys(r)) if (!(c in baseline.current)) baseline.current[c] = null;
        recordPrices(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v?.price ?? null])));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // tylko lotniska wylotu i lista kierunków wpływają na wynik
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes, origins, trip]);

  if (!watched.length) return null;
  return (
    <div className="rounded-lg border border-line p-3" aria-label="Obserwowane kierunki">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
          <Star size={13} className="fill-amber text-amber" aria-hidden="true" /> Obserwowane — najtańszy wyjazd tam i z powrotem (2–7 nocy)
        </p>
        {notifySupported() && (
          <button
            type="button"
            onClick={toggleNotify}
            aria-pressed={notify}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-semibold ${notify ? 'text-cyan' : 'text-ink-2 hover:text-ink'}`}
          >
            {notify ? <Bell size={13} aria-hidden="true" /> : <BellOff size={13} aria-hidden="true" />}
            {notify ? 'Powiadomienia włączone' : 'Powiadamiaj o spadkach cen'}
          </button>
        )}
      </div>
      {notifyMsg && <p className="mb-2 text-[13px] text-ink-2">{notifyMsg}</p>}
      <ul className="flex flex-wrap gap-2">
        {watched.map((w) => {
          const b = best[w.code];
          const prev = baseline.current[w.code];
          const delta = b && prev != null ? b.price - prev : 0;
          return (
            <li key={w.code} className="flex items-stretch overflow-hidden rounded-lg border border-line-2 bg-panel-2">
              <button type="button" onClick={() => onPick(w.code)} className="px-2.5 py-1.5 text-left hover:bg-panel-3">
                <span className="block text-[14px] font-bold text-ink">
                  {w.city} <span aria-hidden="true">{flagEmoji(w.countryCode)}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[13px] tabular-nums">
                  {b === undefined ? (
                    <span className="text-muted">…</span>
                  ) : b === null ? (
                    <span className="text-muted">brak lotów</span>
                  ) : (
                    <>
                      <span className="text-ink-2">od {money(b.price)}</span>
                      {Math.abs(delta) >= 5 && (
                        <span className={`inline-flex items-center gap-0.5 font-semibold ${delta < 0 ? 'text-green' : 'text-amber'}`} title="Zmiana od poprzedniej wizyty">
                          {delta < 0 ? <TrendingDown size={12} aria-hidden="true" /> : <TrendingUp size={12} aria-hidden="true" />}
                          {delta < 0 ? '−' : '+'}
                          {money(Math.abs(delta))}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </button>
              <button type="button" onClick={() => toggleWatch(w)} className="px-1.5 text-muted hover:text-amber" aria-label={`Przestań obserwować: ${w.city}`}>
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function WatchButton({ d, className = '' }: { d: { code: string; city: string; countryCode: string }; className?: string }) {
  const on = useWatched().some((w) => w.code === d.code);
  return (
    <button
      type="button"
      onClick={() => toggleWatch(d)}
      aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[14px] font-semibold ${on ? 'border-amber/60 text-amber' : 'border-line-2 text-ink-2 hover:border-cyan hover:text-ink'} ${className}`}
    >
      <Star size={15} className={on ? 'fill-amber' : ''} aria-hidden="true" />
      {on ? 'Obserwujesz' : 'Obserwuj kierunek'}
    </button>
  );
}
