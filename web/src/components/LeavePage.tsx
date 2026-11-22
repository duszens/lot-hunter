/**
 * Podstrona „Planer urlopu” (?urlop): jak rozłożyć dni urlopu w roku, żeby mieć najwięcej wolnego w ciągu
 * (shared/leave-planner.ts), a dla terminów, na które są już ceny — najtańsze kierunki na każdy wyjazd.
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarArrowDown, CalendarRange } from 'lucide-react';
import { fetchDealsMany, fetchMeta, type Deal, type Meta } from '../lib/api';
import { DEFAULT_FILTERS } from '../lib/query';
import { dayShort, flagEmoji, money } from '../lib/format';
import { addDays, diffDays, todayPL } from '../../../shared/dates';
import { planLeave, type LeaveWindow } from '../../../shared/leave-planner';
import { holidayName } from '../../../shared/holidays';
import { buildIcs, downloadIcs } from '../lib/ics';
import { SiteHeader } from './SiteHeader';

const input = 'h-9 w-20 rounded-lg border border-line bg-panel-2 px-2 text-[15px] font-semibold text-ink';
const select = 'h-9 rounded-lg border border-line bg-panel-2 px-2 text-[15px] font-semibold text-ink';
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

const dayWord = (n: number) => (n === 1 ? 'dzień' : 'dni');

function readParams() {
  const p = new URLSearchParams(location.search);
  const today = todayPL();
  const thisYear = Number(today.slice(0, 4));
  // od października planujemy już następny rok
  const defYear = today.slice(5, 7) >= '10' ? thisYear + 1 : thisYear;
  const n = (k: string, d: number, lo: number, hi: number) => {
    const v = Number(p.get(k));
    return p.has(k) && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d;
  };
  return {
    year: n('rok', defYear, thisYear, thisYear + 2),
    leave: n('dni', 26, 1, 40),
    trips: n('wyjazdy', 5, 1, 8),
    summer: p.get('lato') !== '0',
  };
}

export default function LeavePage() {
  const init = useMemo(readParams, []);
  const [year, setYear] = useState(init.year);
  const [leave, setLeave] = useState(init.leave);
  const [trips, setTrips] = useState(init.trips);
  const [summer, setSummer] = useState(init.summer);
  const [meta, setMeta] = useState<Meta | null>(null);
  const today = todayPL();
  const thisYear = Number(today.slice(0, 4));

  useEffect(() => {
    fetchMeta().then(setMeta, () => {});
  }, []);
  useEffect(() => {
    document.title = `Planer urlopu ${year}: jak wziąć ${leave} dni urlopu i mieć najwięcej wolnego — Lot Hunter`;
    const u = new URL(location.href);
    u.search = `?urlop&rok=${year}&dni=${leave}&wyjazdy=${trips}${summer ? '' : '&lato=0'}`;
    history.replaceState(null, '', u);
  }, [year, leave, trips, summer]);

  const plan = useMemo(
    () => planLeave({ year, leave, trips, summer, from: year === thisYear ? addDays(today, 1) : undefined }),
    [year, leave, trips, summer, thisYear, today],
  );
  const horizonEnd = addDays(today, meta?.horizonDays ?? 180);
  const priced = useMemo(() => plan.windows.filter((w) => w.start <= horizonEnd && w.start > today), [plan, horizonEnd, today]);
  const [deals, setDeals] = useState<Record<string, Deal[]>>({});
  useEffect(() => {
    if (!meta || !priced.length) return;
    let live = true;
    setDeals({});
    // wylot w pierwszy dzień wolny (albo dzień wcześniej wieczorem), powrót w ostatni — z elastycznością ±1 dzień
    fetchDealsMany(priced.map((w) => ({ ...DEFAULT_FILTERS, out: w.start, back: w.end, flex: 1, sort: 'price' as const, minDiscount: -100 })))
      .then((r) => live && setDeals(Object.fromEntries(priced.map((w, i) => [w.start, r[i] ?? []]))))
      .catch(() => live && setDeals(Object.fromEntries(priced.map((w) => [w.start, []]))));
    return () => {
      live = false;
    };
  }, [meta, priced]);

  const ics = () => {
    const events = plan.windows.map((w, i) => ({
      uid: `urlop-${w.start}-${i}`,
      title: `Wolne: ${w.days} dni (urlop ${w.leave})`,
      start: w.start,
      end: addDays(w.end, 1),
      description: w.leave ? `Dni urlopu: ${w.leaveDates.map(dayShort).join(', ')}` : 'Bez urlopu',
      url: location.href,
    }));
    downloadIcs(buildIcs(events, `Urlop ${year}`), `urlop-${year}.ics`);
  };

  return (
    <div className="min-h-dvh">
      <SiteHeader current="leave" />
      <main className="mx-auto max-w-5xl px-4 pb-14 pt-6 sm:px-6">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Planer urlopu {year}</h1>
        <p className="mt-1 max-w-2xl text-[15px] text-ink-2">
          Podaj, ile masz dni urlopu — ułożymy je przy świętach i weekendach tak, żeby wolnego w ciągu było jak najwięcej. Na terminy, na które
          linie już sprzedają bilety, pokazujemy najtańsze kierunki.
        </p>

        <div className="mt-5 flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel p-4">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Rok
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={select}>
              {[thisYear, thisYear + 1, thisYear + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Dni urlopu
            <input type="number" min={1} max={40} value={leave} onChange={(e) => setLeave(Math.max(1, Math.min(40, Number(e.target.value) || 1)))} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Najwyżej wyjazdów
            <select value={trips} onChange={(e) => setTrips(Number(e.target.value))} className={select}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-9 items-center gap-1.5 text-[14px] text-ink-2">
            <input type="checkbox" className="size-4 accent-[var(--cyan)]" checked={summer} onChange={(e) => setSummer(e.target.checked)} />
            jeden dłuższy wyjazd latem (od 9 dni)
          </label>
        </div>

        {plan.windows.length === 0 ? (
          <p className="mt-5 text-ink-2">Nie da się ułożyć planu przy tych ustawieniach — spróbuj więcej dni urlopu albo bez wyjazdu latem.</p>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-baseline justify-between gap-3">
              <p className="text-[17px] text-ink-2">
                <span className="text-[26px] font-extrabold tabular-nums text-cyan">{plan.days}</span> dni wolnego w {plan.windows.length}{' '}
                {plan.windows.length === 1 ? 'wyjeździe' : 'wyjazdach'} za <span className="font-bold text-ink">{plan.leave}</span> {dayWord(plan.leave)} urlopu
                {plan.leave < leave && <span className="text-muted"> (zostaje {leave - plan.leave} do wykorzystania dowolnie)</span>}
              </p>
              <button
                type="button"
                onClick={ics}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel-2 px-3 text-[14px] font-semibold text-ink-2 hover:border-cyan hover:text-ink"
              >
                <CalendarArrowDown size={15} aria-hidden="true" />
                Do kalendarza (.ics)
              </button>
            </div>
            <YearStrip year={year} windows={plan.windows} />
            <ol className="mt-5 space-y-3">
              {plan.windows.map((w) => (
                <WindowCard key={w.start} w={w} priced={priced.includes(w)} deals={deals[w.start] ?? null} />
              ))}
            </ol>
          </>
        )}
        <p className="mt-6 text-[13px] text-muted">
          Liczymy dni ustawowo wolne (z Wigilią od 2025 r.) i weekendy. Za święto w sobotę pracodawca musi oddać dzień wolny — możesz go dołożyć do
          planu. Wyjazd zaczyna się i kończy w dniu wolnym; każdy dzień urlopu musi dawać co najmniej 1,4 dnia wolnego.
        </p>
      </main>
    </div>
  );
}

/** Rok w pigułce: wiersz na miesiąc, kratka na dzień — weekendy, święta, wybrane wyjazdy i dni urlopu. */
function YearStrip({ year, windows }: { year: number; windows: LeaveWindow[] }) {
  const inWin = (d: string) => windows.some((w) => d >= w.start && d <= w.end);
  const isLeave = new Set(windows.flatMap((w) => w.leaveDates));
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-panel p-3" aria-hidden="true">
      <div className="grid min-w-[560px] gap-[3px]" style={{ gridTemplateColumns: '2.2rem repeat(31, minmax(0, 1fr))' }}>
        {MONTHS.map((m, i) => {
          const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
          const n = new Date(Date.UTC(year, i + 1, 0)).getUTCDate();
          return [
            <span key={m} className="text-[11px] leading-[14px] text-muted">
              {m}
            </span>,
            ...Array.from({ length: 31 }, (_, k) => {
              if (k >= n) return <span key={`${m}${k}`} />;
              const d = `${ym}-${String(k + 1).padStart(2, '0')}`;
              const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
              const free = dow === 0 || dow === 6 || Boolean(holidayName(d));
              const bg = isLeave.has(d) ? 'var(--amber)' : inWin(d) ? 'var(--cyan)' : free ? 'var(--line-2)' : 'var(--panel-3)';
              return <span key={d} className="h-[14px] rounded-[2px]" style={{ background: bg }} />;
            }),
          ];
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-cyan" />wolne w wyjeździe</span>
        <span><span className="mr-1 inline-block size-2 rounded-sm bg-amber" />dzień urlopu</span>
        <span><span className="mr-1 inline-block size-2 rounded-sm" style={{ background: 'var(--line-2)' }} />weekend lub święto</span>
      </p>
    </div>
  );
}

function WindowCard({ w, priced, deals }: { w: LeaveWindow; priced: boolean; deals: Deal[] | null }) {
  const nights = diffDays(w.start, w.end);
  const link = `${import.meta.env.BASE_URL}?wylot=${w.start}&powrot=${w.end}&flex=1`;
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[18px] font-bold text-ink">
          <CalendarRange size={16} className="mr-1.5 inline-block align-[-2px] text-cyan" aria-hidden="true" />
          {dayShort(w.start)} – {dayShort(w.end)}
        </p>
        <p className="text-[15px] text-ink-2">
          <span className="font-bold text-ink">{w.days} dni wolnego</span>,{' '}
          {w.leave ? (
            <>
              urlop: <span className="font-semibold text-amber">{w.leave}</span> {dayWord(w.leave)}
            </>
          ) : (
            <span className="font-semibold text-green">bez urlopu</span>
          )}
        </p>
      </div>
      <p className="mt-0.5 text-[14px] text-muted">
        {w.holidays.length > 0 && <>{w.holidays.join(', ')}. </>}
        {w.leave > 0 && <>Urlop: {w.leaveDates.map(dayShort).join(', ')}.</>}
      </p>
      {priced ? (
        <div className="mt-2.5">
          {!deals && <div className="h-14 animate-pulse rounded-lg bg-panel-2" />}
          {deals && deals.length === 0 && <p className="text-[14px] text-ink-2">Na ten termin nie znaleźliśmy lotów tam i z powrotem.</p>}
          {deals && deals.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {deals.map((d) => (
                <li key={d.id}>
                  <a
                    href={`${import.meta.env.BASE_URL}?okazja=${encodeURIComponent(d.id)}`}
                    className="flex items-baseline justify-between gap-2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-[14px] hover:border-cyan"
                  >
                    <span className="min-w-0 truncate text-ink">
                      {d.destination.city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>{' '}
                      <span className="text-muted">
                        {d.origin.code} · {dayShort(d.outbound.date)}–{d.inbound ? dayShort(d.inbound.date) : ''}
                      </span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-cyan">{money(d.price)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <a href={link} className="mt-2 inline-block text-[14px] font-semibold text-cyan hover:underline">
            Wszystkie kierunki w tym terminie ({nights} {nights === 1 ? 'noc' : nights < 5 ? 'noce' : 'nocy'})
          </a>
        </div>
      ) : (
        <p className="mt-2 text-[14px] text-muted">
          Ceny lotów pojawią się, gdy linie zaczną sprzedawać bilety na ten termin (zwykle ok. pół roku wcześniej) — dodaj termin do kalendarza i wróć
          później.
        </p>
      )}
    </li>
  );
}
