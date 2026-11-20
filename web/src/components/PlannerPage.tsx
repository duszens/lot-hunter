/**
 * Planer podróży (?planer): wybór kierunku i terminu → najtańsze wyjazdy z pełnym kosztem → plan:
 * dzień po dniu z atrakcjami, pogodą i świętami, koszty dla grupy, lista rzeczy przed wyjazdem,
 * eksport do kalendarza, druk i udostępnianie linkiem. Plany zapisywane w przeglądarce.
 *
 * Adresy: ?planer (start, ?planer&cel=BCN — z wybranym kierunkiem), ?planer=<id> (plan), ?planer#p=<plan> (udostępniony).
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BedDouble,
  CalendarPlus,
  Check,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coins,
  Copy,
  Leaf,
  ListChecks,
  MapPin,
  NotebookPen,
  PartyPopper,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Printer,
  Route,
  Search,
  Share2,
  Sun,
  Sunset,
  Ticket,
  Trash2,
  Wallet,
  WandSparkles,
  X,
} from 'lucide-react';
import { fetchDealById, fetchDeals, fetchMeta, type Deal, type Filters, type GeoAirport, type Meta } from '../lib/api';
import { BAG_OPTIONS, transfers, useTrip } from '../lib/trip';
import { dayShort, flagEmoji, money, nightsLabel } from '../lib/format';
import { addDays, todayPL } from '../../../shared/dates';
import { sunDay } from '../../../shared/sun';
import { carKmEquivalent } from '../../../shared/travel-info';
import { eventsFor } from '../../../shared/events';
import { fetchDestHolidays, fetchForecast, forecastAvailable, weatherLabel, type DestHoliday, type ForecastDay } from '../lib/live';
import { buildIcs, dealEvents, downloadIcs } from '../lib/ics';
import {
  autoPlan,
  checklist,
  decodePlan,
  deletePlan,
  encodePlan,
  loadPlans,
  newPlan,
  planCost,
  shiftTime,
  tripCo2,
  tripDays,
  uid,
  upsertPlan,
  type DayInfo,
  type Plan,
  type PlanItem,
} from '../lib/plans';
import { hoursLabel, imgAt, KIND_LABEL, richGuide, type RichGuide, type RichSight } from '../lib/sights';
import { SiteHeader } from './SiteHeader';
import { SightsMap } from './SightsPage';

const SightsStreetMap = lazy(() => import('./SightsStreetMap'));
/** Kolory dni na mapie (kolejne dni planu). */
const DAY_COLORS = ['#5ad2e6', '#f5b547', '#63db95', '#f25cd0', '#a98bff', '#ff8a65', '#e4ecf1'];

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const hhmm = (local: string | null | undefined) => (local && local.length >= 16 ? local.slice(11, 16) : '—');
const dm = (date: string) => `${Number(date.slice(8))}.${date.slice(5, 7)}`;

const allDest = (meta: Meta | null): GeoAirport[] => {
  if (!meta) return [];
  const seen = new Map<string, GeoAirport>();
  for (const a of [...meta.destinations, ...(meta.viaDestinations ?? [])]) if (!seen.has(a.code)) seen.set(a.code, a);
  return [...seen.values()].sort((a, b) => a.city.localeCompare(b.city, 'pl'));
};

export default function PlannerPage() {
  const params = new URLSearchParams(location.search);
  const planId = params.get('planer') ?? '';
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState<Plan | null | undefined>(location.hash.startsWith('#p=') ? undefined : null);
  useEffect(() => {
    fetchMeta().then(setMeta, (e: Error) => setError(e.message));
    if (location.hash.startsWith('#p=')) decodePlan(location.hash.slice(3)).then(setShared);
  }, []);

  return (
    <div className="min-h-dvh">
      <SiteHeader current="planner" />
      {error && (
        <p className="m-5 rounded-lg border border-amber/40 bg-amber/10 p-4 text-ink" role="alert">
          Nie udało się wczytać danych: {error}
        </p>
      )}
      {shared === undefined ? (
        <div className="mx-auto mt-6 h-64 max-w-6xl animate-pulse rounded-xl bg-panel" />
      ) : shared ? (
        <SharedPlan plan={shared} meta={meta} />
      ) : planId ? (
        <StoredPlan id={planId} meta={meta} />
      ) : (
        <PlannerHome meta={meta} initialDest={params.get('cel')?.toUpperCase() ?? ''} />
      )}
    </div>
  );
}

/* ====================================================================== */
/* Start: moje plany i wyszukiwanie terminów                              */
/* ====================================================================== */

type SortMode = 'full' | 'value' | 'date';

/** Filtry bazowe do zapytań planera (resztę ustawia funkcja silnika). */
const BASE_FILTERS: Filters = {
  origins: ['KTW', 'KRK'],
  tripType: 'return',
  minNights: 1,
  maxNights: 30,
  month: '',
  period: '',
  countries: [],
  dest: '',
  maxPrice: null,
  weekendOnly: false,
  mixAirports: true,
  minDiscount: -100,
  maxLeave: null,
  minTemp: null,
  minSea: null,
  minDaylight: null,
  budget: null,
  sort: 'full',
};

function PlannerHome({ meta, initialDest }: { meta: Meta | null; initialDest: string }) {
  useEffect(() => {
    document.title = 'Planer podróży — loty, hotel, plan zwiedzania i koszty | Lot Hunter';
  }, []);
  const { prefs, setPrefs, settings } = useTrip(meta?.origins);
  const [plans, setPlans] = useState<Plan[]>(loadPlans);
  const dests = useMemo(() => allDest(meta), [meta]);
  const [dest, setDest] = useState(initialDest);
  const [q, setQ] = useState('');
  const [origins, setOrigins] = useState<string[]>(['KTW', 'KRK']);
  const today = todayPL();
  const [from, setFrom] = useState(addDays(today, 7));
  const [to, setTo] = useState(addDays(today, 75));
  const [minN, setMinN] = useState(2);
  const [maxN, setMaxN] = useState(5);
  const [sort, setSort] = useState<SortMode>('full');
  const [results, setResults] = useState<Deal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);

  const destAp = dests.find((d) => d.code === dest);
  const viaOnly = !!destAp?.via && !destAp.from;
  const options = dests.filter((d) => !q || norm(`${d.city} ${d.country} ${d.code}`).includes(norm(q)));
  const horizon = addDays(today, meta?.horizonDays ?? 180);

  const search = useCallback(() => {
    if (!dest) return;
    setBusy(true);
    setErr(null);
    setDay(null);
    const f: Filters = {
      origins,
      tripType: viaOnly ? 'connect' : 'return',
      minNights: minN,
      maxNights: Math.max(minN, maxN),
      month: '',
      period: '',
      countries: [],
      dest,
      maxPrice: null,
      weekendOnly: false,
      mixAirports: true,
      minDiscount: -100,
      maxLeave: null,
      minTemp: null,
      minSea: null,
      minDaylight: null,
      budget: null,
      sort: 'full',
      from,
      to,
      perRoute: 400,
      limit: 400,
      allDates: true,
    };
    fetchDeals(f, settings)
      .then((r) => setResults(r.deals.filter((d) => d.inbound)))
      .catch((e: Error) => e.name !== 'AbortError' && setErr(e.message))
      .finally(() => setBusy(false));
  }, [dest, origins, viaOnly, minN, maxN, from, to, settings]);

  // od razu po wybraniu kierunku z adresu (?planer&cel=BCN)
  useEffect(() => {
    if (initialDest && meta) search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const total = (d: Deal) => d.cost?.total ?? d.price;
  const sorted = useMemo(() => {
    if (!results) return [];
    const list = day ? results.filter((d) => d.outbound.date === day) : results;
    const key = (d: Deal) =>
      sort === 'date' ? Date.parse(d.outbound.date) : sort === 'value' ? (d.cost?.perDay ?? total(d) / Math.max(0.5, d.onSite?.days ?? 1)) : total(d);
    return [...list].sort((a, b) => key(a) - key(b)).slice(0, 60);
  }, [results, sort, day]);

  // najtańszy wyjazd na każdy dzień wylotu (pasek cen)
  const strip = useMemo(() => {
    if (!results?.length) return [];
    const best = new Map<string, number>();
    for (const d of results) best.set(d.outbound.date, Math.min(best.get(d.outbound.date) ?? Infinity, total(d)));
    const days: { date: string; v: number | null }[] = [];
    for (let x = from; x <= to && days.length < 200; x = addDays(x, 1)) days.push({ date: x, v: best.get(x) ?? null });
    return days;
  }, [results, from, to]);
  const vals = strip.map((s) => s.v).filter((v): v is number => v != null);
  const [vmin, vmax] = [Math.min(...vals), Math.max(...vals)];

  const start = (d: Deal) => {
    const p = newPlan(d, prefs.people, prefs.bag);
    upsertPlan(p);
    location.href = `?planer=${p.id}`;
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-6">
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Planer podróży</h1>
      <p className="mt-1 max-w-3xl text-[15px] text-ink-2">
        Wybierz kierunek i okno dat. Pokażemy wszystkie terminy z pełnym kosztem (loty, bagaż, dojazdy, hotel), a po wyborze ułożymy
        plan dzień po dniu z atrakcjami, pogodą i świętami, policzymy koszty dla grupy i przygotujemy listę rzeczy przed wyjazdem.
      </p>

      {plans.length > 0 && (
        <section className="mt-6" aria-labelledby="my-plans">
          <h2 id="my-plans" className="text-[13px] font-semibold uppercase tracking-wider text-muted">
            Moje plany
          </h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((p) => {
              const past = (p.deal.inbound?.date ?? p.deal.outbound.date) < today;
              return (
                <li key={p.id} className={`flex items-stretch rounded-xl border border-line bg-panel ${past ? 'opacity-60' : ''}`}>
                  <a href={`?planer=${p.id}`} className="min-w-0 flex-1 p-3 hover:bg-panel-2">
                    <span className="block truncate text-[17px] font-bold text-ink">
                      {p.deal.destination.city} <span aria-hidden="true">{flagEmoji(p.deal.destination.countryCode)}</span>
                    </span>
                    <span className="block text-[14px] text-ink-2">
                      {dayShort(p.deal.outbound.date)} – {p.deal.inbound ? dayShort(p.deal.inbound.date) : ''} · {p.people}{' '}
                      {p.people === 1 ? 'osoba' : 'osoby'}
                    </span>
                    <span className="block text-[13px] text-muted">
                      {money(planCost(p).perPerson)} / os. · {Object.values(p.days).flat().length} punktów planu{past ? ' · minął' : ''}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirm(`Usunąć plan: ${p.deal.destination.city}?`)) return;
                      deletePlan(p.id);
                      setPlans(loadPlans());
                    }}
                    className="px-3 text-muted hover:text-amber"
                    aria-label={`Usuń plan ${p.deal.destination.city}`}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-6 rounded-xl border border-line bg-panel p-4 sm:p-5" aria-labelledby="new-plan">
        <h2 id="new-plan" className="text-[19px] font-bold text-ink">
          Nowy plan
        </h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <p className="mb-1 text-[13px] font-semibold text-muted">Dokąd</p>
            {destAp ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-lg border border-cyan-dim bg-cyan/5 px-3 py-2 text-[16px] font-bold text-ink">
                  {destAp.city} <span aria-hidden="true">{flagEmoji(destAp.countryCode)}</span>
                  <span className="font-mono text-[13px] text-muted">{destAp.code}</span>
                </span>
                <button type="button" onClick={() => setDest('')} className="text-[14px] font-semibold text-cyan hover:underline">
                  zmień
                </button>
                {viaOnly && <span className="text-[13px] text-amber">tylko z przesiadką</span>}
              </div>
            ) : (
              <>
                <label className="flex items-center gap-2 rounded-lg border border-line-2 bg-bg px-3 focus-within:border-cyan">
                  <Search size={16} className="text-muted" aria-hidden="true" />
                  <span className="sr-only">Szukaj kierunku</span>
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Miasto albo kraj"
                    className="h-10 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
                  />
                </label>
                <ul className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto" aria-label="Kierunki">
                  {options.slice(0, q ? 60 : 200).map((d) => (
                    <li key={d.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setDest(d.code);
                          setQ('');
                          setResults(null);
                        }}
                        className="rounded-full border border-line px-2.5 py-1 text-[14px] text-ink-2 hover:border-cyan hover:text-ink"
                      >
                        {d.city}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-[14px]">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-muted">Wylot od</span>
              <input type="date" value={from} min={addDays(today, 1)} max={horizon} onChange={(e) => setFrom(e.target.value)} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-muted">Wylot do</span>
              <input type="date" value={to} min={from} max={horizon} onChange={(e) => setTo(e.target.value)} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-muted">Nocy od–do</span>
              <span className="flex items-center gap-1.5">
                <input type="number" min={1} max={21} value={minN} onChange={(e) => setMinN(Number(e.target.value) || 1)} className="h-10 w-16 rounded-lg border border-line-2 bg-bg px-2 text-ink" />
                –
                <input type="number" min={1} max={21} value={maxN} onChange={(e) => setMaxN(Number(e.target.value) || 1)} className="h-10 w-16 rounded-lg border border-line-2 bg-bg px-2 text-ink" />
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-muted">Osoby</span>
              <select value={prefs.people} onChange={(e) => setPrefs({ ...prefs, people: Number(e.target.value) })} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink">
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'osoba' : 'osoby'}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-muted">Bagaż na osobę</span>
              <select value={prefs.bag} onChange={(e) => setPrefs({ ...prefs, bag: e.target.value as typeof prefs.bag })} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink">
                {BAG_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <fieldset className="flex items-center gap-1.5 text-[14px]">
            <legend className="sr-only">Lotniska wylotu</legend>
            <span className="mr-1 font-semibold text-muted">Z:</span>
            {(meta?.origins ?? []).map((o) => {
              const on = origins.includes(o.code);
              return (
                <button
                  key={o.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setOrigins(on ? origins.filter((x) => x !== o.code) : [...origins, o.code])}
                  className={`rounded-full border px-2.5 py-1 font-mono text-[13px] font-semibold ${on ? 'border-cyan bg-cyan/10 text-ink' : 'border-line text-muted'}`}
                  title={o.city}
                >
                  {o.code}
                </button>
              );
            })}
          </fieldset>
          <button
            type="button"
            onClick={search}
            disabled={!dest || busy || !origins.length}
            className="ml-auto inline-flex items-center gap-2 rounded-lg bg-cyan px-4 py-2 text-[15px] font-bold text-bg hover:brightness-110 disabled:opacity-50"
          >
            <Search size={16} aria-hidden="true" />
            {busy ? 'Szukam…' : 'Pokaż terminy'}
          </button>
        </div>
      </section>

      {err && (
        <p className="mt-4 rounded-lg border border-amber/40 bg-amber/10 p-3 text-ink" role="alert">
          {err}
        </p>
      )}

      {results && (
        <section className="mt-6" aria-labelledby="results-title">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="results-title" className="text-[19px] font-bold text-ink">
              {results.length ? `${destAp?.city ?? dest}: ${results.length} ${results.length === 1 ? 'termin' : results.length % 10 >= 2 && results.length % 10 <= 4 && (results.length % 100 < 12 || results.length % 100 > 14) ? 'terminy' : 'terminów'}` : `${destAp?.city ?? dest}: brak lotów w tych datach`}
            </h2>
            {results.length > 0 && (
              <label className="flex items-center gap-2 text-[14px] text-muted">
                Sortuj
                <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} className="h-8 rounded-lg border border-line bg-panel-2 px-2 font-semibold text-ink">
                  <option value="full">najniższy koszt całkowity</option>
                  <option value="value">najtaniej za dzień na miejscu</option>
                  <option value="date">najbliższy termin</option>
                </select>
              </label>
            )}
          </div>
          {!results.length && (
            <p className="mt-1 text-ink-2">Spróbuj szerszego okna dat, innej liczby nocy albo dodaj lotnisko wylotu.</p>
          )}

          {strip.length > 0 && vals.length > 0 && (
            <figure className="mt-3 rounded-xl border border-line bg-panel p-3">
              <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-muted">
                <span>Najtańszy wyjazd na osobę wg dnia wylotu — kliknij słupek, żeby zobaczyć tylko ten dzień.</span>
                {day && (
                  <button type="button" onClick={() => setDay(null)} className="inline-flex items-center gap-1 font-semibold text-cyan">
                    <X size={13} aria-hidden="true" /> wszystkie dni
                  </button>
                )}
              </figcaption>
              <div className="flex h-24 items-end gap-px overflow-x-auto" role="list">
                {strip.map((s) => {
                  const h = s.v == null ? 0 : 18 + ((vmax === vmin ? 0.5 : (vmax - s.v) / (vmax - vmin)) * 78);
                  const cheap = s.v != null && s.v <= vmin + (vmax - vmin) * 0.2;
                  return (
                    <button
                      key={s.date}
                      type="button"
                      role="listitem"
                      disabled={s.v == null}
                      onClick={() => setDay(day === s.date ? null : s.date)}
                      title={s.v == null ? `${dm(s.date)}: brak lotów` : `${dayShort(s.date)}: od ${money(s.v)} / os.`}
                      className="group relative min-w-[6px] flex-1"
                      style={{ height: '100%' }}
                    >
                      <span
                        className={`absolute inset-x-0 bottom-0 rounded-t-sm ${
                          s.date === day ? 'bg-magenta' : cheap ? 'bg-green' : s.v == null ? 'bg-line' : 'bg-bar group-hover:bg-bar-hover'
                        }`}
                        style={{ height: s.v == null ? 2 : `${h}%` }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[11px] text-muted">
                <span>{dm(strip[0].date)}</span>
                <span>
                  od {money(vmin)} do {money(vmax)}
                </span>
                <span>{dm(strip[strip.length - 1].date)}</span>
              </div>
            </figure>
          )}

          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {sorted.map((d) => (
              <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                <div className="min-w-0">
                  <p className="text-[16px] font-bold text-ink">
                    {dayShort(d.outbound.date)} – {dayShort(d.inbound!.date)}{' '}
                    <span className="font-normal text-muted">{nightsLabel(d.nights ?? 0)}</span>
                  </p>
                  <p className="truncate text-[13px] text-ink-2">
                    <span className="font-mono">{d.origin.code}</span> {hhmm(d.outbound.depTime)} → powrót {hhmm(d.inbound!.depTime)}
                    {d.returnTo && d.returnTo.code !== d.origin.code && <> do <span className="font-mono">{d.returnTo.code}</span></>}
                    {d.onSite && <> · {d.onSite.days.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} dnia zwiedzania</>}
                    {d.weather && <> · {Math.round(d.weather.tmax)}°C</>}
                  </p>
                  <p className="text-[13px] text-muted">
                    loty {money(d.price)}
                    {d.hotel ? <> · nocleg {d.hotel.exact ? '' : 'ok. '}{money((d.cost?.hotel ?? 0))}</> : ' · bez ceny hotelu'}
                    {d.discount > 0.15 && <span className="text-green"> · loty −{Math.round(d.discount * 100)}%</span>}
                  </p>
                </div>
                <p className="text-right">
                  <span className="block text-[20px] font-extrabold leading-none text-ink tabular-nums">{money(total(d))}</span>
                  <span className="text-[12px] text-muted">na osobę, wszystko</span>
                </p>
                <button
                  type="button"
                  onClick={() => start(d)}
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan px-3 py-2 text-[14px] font-bold text-cyan hover:bg-cyan/10 sm:col-span-1"
                >
                  <Route size={15} aria-hidden="true" /> Zaplanuj
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SurpriseWeekend origins={origins} settings={settings} onPlan={start} />
    </main>
  );
}

/* ====================================================================== */
/* Plan                                                                   */
/* ====================================================================== */

function StoredPlan({ id, meta }: { id: string; meta: Meta | null }) {
  const [plan, setPlan] = useState<Plan | null>(() => loadPlans().find((p) => p.id === id) ?? null);
  const change = (p: Plan) => {
    setPlan(p);
    upsertPlan(p);
  };
  if (!plan) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-lg font-semibold text-ink">Nie ma takiego planu w tej przeglądarce.</p>
        <p className="mt-1 text-ink-2">Plany są zapisywane tylko na urządzeniu, na którym je utworzono. Żeby przenieść plan, użyj „Udostępnij”.</p>
        <a href="?planer" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-cyan">
          <ArrowLeft size={16} aria-hidden="true" /> Planer podróży
        </a>
      </main>
    );
  }
  return <PlanView plan={plan} onChange={change} meta={meta} />;
}

function SharedPlan({ plan: initial, meta }: { plan: Plan; meta: Meta | null }) {
  const [plan, setPlan] = useState(initial);
  const save = () => {
    const p = { ...plan, id: uid() };
    upsertPlan(p);
    location.href = `?planer=${p.id}`;
  };
  return (
    <>
      <div className="border-b border-cyan-dim bg-cyan/5 px-4 py-3 sm:px-6 print:hidden">
        <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 text-[15px] text-ink">
          Ktoś udostępnił Ci plan wyjazdu. Możesz go przeglądać i zmieniać, a żeby go zachować — zapisz u siebie.
          <button type="button" onClick={save} className="rounded-lg bg-cyan px-3 py-1.5 text-[14px] font-bold text-bg">
            Zapisz w moich planach
          </button>
        </p>
      </div>
      <PlanView plan={plan} onChange={setPlan} meta={meta} />
    </>
  );
}

type Tab = 'sights' | 'costs' | 'check' | 'notes';

const WIcon = ({ code, size = 15 }: { code: number; size?: number }) => {
  const k = weatherLabel(code).icon;
  const C = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }[k];
  return <C size={size} aria-hidden="true" className={k === 'sun' || k === 'partly' ? 'text-amber' : 'text-ink-2'} />;
};

function PlanView({ plan, onChange, meta }: { plan: Plan; onChange: (p: Plan) => void; meta: Meta | null }) {
  const d = plan.deal;
  const city = d.destination.city;
  const days = useMemo(() => tripDays(d), [d]);
  const [guide, setGuide] = useState<RichGuide | null>(null);
  const [forecast, setForecast] = useState<ForecastDay[]>([]);
  const [holidays, setHolidays] = useState<DestHoliday[]>([]);
  const [tab, setTab] = useState<Tab>('sights');
  const [street, setStreet] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const { prefs, settings } = useTrip(meta?.origins);
  const [fresh, setFresh] = useState<{ state: 'busy' | 'gone' | 'ok'; deal?: Deal } | null>(null);
  const refresh = () => {
    setFresh({ state: 'busy' });
    fetchDealById(d.id, BASE_FILTERS, { ...settings, people: plan.people })
      .then((nd) => setFresh(nd ? { state: 'ok', deal: nd } : { state: 'gone' }))
      .catch(() => setFresh({ state: 'gone' }));
  };
  const applyFresh = (nd: Deal) => {
    const name = plan.hotelIdx != null ? d.hotel?.offers[plan.hotelIdx]?.name : undefined;
    const idx = name ? (nd.hotel?.offers.findIndex((o) => o.name === name) ?? -1) : -1;
    onChange({ ...plan, deal: { ...nd, hotel: nd.hotel ? { ...nd.hotel, offers: nd.hotel.offers.slice(0, 8) } : null }, hotelIdx: idx >= 0 ? idx : nd.hotel?.offers.length ? 0 : null, created: new Date().toISOString() });
    setFresh(null);
  };

  const destAp = useMemo(() => allDest(meta).find((a) => a.code === d.destination.code), [meta, d.destination.code]);
  useEffect(() => {
    document.title = `Plan: ${city} ${dm(d.outbound.date)}–${d.inbound ? dm(d.inbound.date) : ''} | Lot Hunter`;
    richGuide(d.destination.code).then(setGuide);
  }, [city, d]);
  useEffect(() => {
    if (!days.length) return;
    const [start, end] = [days[0].date, days[days.length - 1].date];
    fetchDestHolidays(d.destination.countryCode, start, end).then(setHolidays, () => setHolidays([]));
    if (destAp?.lat != null && destAp.lon != null && forecastAvailable(start)) {
      fetchForecast(destAp.lat, destAp.lon, start, end).then(setForecast, () => setForecast([]));
    }
  }, [days, destAp, d.destination.countryCode]);

  const set = (patch: Partial<Plan>) => onChange({ ...plan, ...patch });
  const sightOf = (id?: string) => guide?.sights.find((s) => s.id === id);
  const plannedIds = new Set(Object.values(plan.days).flatMap((items) => items.map((i) => i.sight).filter(Boolean) as string[]));
  const dayOfSight = (id: string) => Object.entries(plan.days).find(([, items]) => items.some((i) => i.sight === id))?.[0];
  const cost = planCost(plan);
  const co2 = tripCo2(d);
  const homeTransfer = meta ? transfers(prefs, meta.origins)[d.origin.code] : undefined;
  const offer = plan.hotelIdx != null ? d.hotel?.offers[plan.hotelIdx] : undefined;

  const setDay = (date: string, items: PlanItem[]) => set({ days: { ...plan.days, [date]: items } });
  const addToDay = (date: string, item: PlanItem) => setDay(date, [...(plan.days[date] ?? []), item]);
  const removeSightEverywhere = (sid: string) =>
    set({ days: Object.fromEntries(Object.entries(plan.days).map(([k, v]) => [k, v.filter((i) => i.sight !== sid)])) });

  const exportIcs = () => {
    const ev = dealEvents(d).map((e) => (e.uid.startsWith('pobyt-') && offer ? { ...e, title: `${city}: ${offer.name}`, location: offer.name } : e));
    for (const day of days) {
      const items = plan.days[day.date] ?? [];
      if (!items.length) continue;
      const names = items.map((i) => sightOf(i.sight)?.name ?? i.text ?? '').filter(Boolean);
      ev.push({
        uid: `plan-${plan.id}-${day.date}`,
        title: `${city}, dzień ${day.index + 1}: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`,
        start: day.date,
        end: addDays(day.date, 1),
        description: names.map((n, i) => `${i + 1}. ${n}`).join('\n'),
      });
    }
    downloadIcs(buildIcs(ev, `Wyjazd: ${city}`), `lot-hunter-${d.destination.code.toLowerCase()}-${d.outbound.date}.ics`);
  };

  const share = async () => {
    const code = await encodePlan(plan);
    const url = `${location.origin}${location.pathname}?planer#p=${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Plan wyjazdu: ${city}`, url });
        return;
      }
    } catch {
      // anulowane — kopiujemy
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg('Skopiowano link do planu');
    } catch {
      setShareMsg(url);
    }
    setTimeout(() => setShareMsg(null), 4000);
  };

  const forecastMax = forecast.length ? Math.max(...forecast.map((f) => f.tmax)) : null;
  const checks = checklist(plan, forecastMax);
  const plannedHours = (date: string) => (plan.days[date] ?? []).reduce((s, i) => s + (sightOf(i.sight)?.hours ?? 0.5), 0);

  return (
    <main className="pb-14">
      {/* nagłówek planu */}
      <section className="border-b border-line bg-panel">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
          <a href="?planer" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-cyan print:hidden">
            <ArrowLeft size={15} aria-hidden="true" /> Moje plany
          </a>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[30px] font-extrabold leading-tight tracking-tight text-ink">
                {city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>
              </h1>
              <p className="text-[16px] text-ink-2">
                {dayShort(d.outbound.date)} – {d.inbound ? dayShort(d.inbound.date) : ''} · {nightsLabel(d.nights ?? 0)} ·{' '}
                {plan.people} {plan.people === 1 ? 'osoba' : 'osoby'}
                {d.onSite && <> · {d.onSite.days.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} dnia na zwiedzanie</>}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[28px] font-extrabold leading-none text-ink tabular-nums">{money(cost.perPerson)}</p>
              <p className="text-[13px] text-muted">
                na osobę · razem {money(cost.total)}
                {co2 && <> · ok. {co2} kg CO₂/os.</>}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
            <button type="button" onClick={exportIcs} className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-1.5 text-[14px] font-semibold text-ink hover:border-cyan">
              <CalendarPlus size={15} aria-hidden="true" /> Do kalendarza
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-1.5 text-[14px] font-semibold text-ink hover:border-cyan">
              <Printer size={15} aria-hidden="true" /> Drukuj / PDF
            </button>
            <button type="button" onClick={share} className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-1.5 text-[14px] font-semibold text-ink hover:border-cyan">
              <Share2 size={15} aria-hidden="true" /> Udostępnij
            </button>
            {d.bookLink && (
              <a href={d.bookLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-cyan px-3 py-1.5 text-[14px] font-bold text-bg hover:brightness-110">
                <PlaneTakeoff size={15} aria-hidden="true" /> Rezerwuj loty
              </a>
            )}
            {shareMsg && (
              <span className="inline-flex items-center gap-1 break-all text-[13px] text-green" role="status">
                <Check size={14} aria-hidden="true" /> {shareMsg}
              </span>
            )}
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
            <span>Ceny z dnia {new Date(plan.created).toLocaleDateString('pl-PL')} — przed zakupem sprawdź je u przewoźnika.</span>
            <button type="button" onClick={refresh} disabled={fresh?.state === 'busy'} className="font-semibold text-cyan hover:underline print:hidden">
              {fresh?.state === 'busy' ? 'Sprawdzam…' : 'Sprawdź aktualną cenę'}
            </button>
            {fresh?.state === 'gone' && <span className="text-amber">Tych lotów nie ma już w ostatnim skanie (wyprzedane albo poza zakresem).</span>}
            {fresh?.state === 'ok' && fresh.deal && (
              <span className="text-[13px]">
                Loty teraz: <span className="font-semibold text-ink">{money(fresh.deal.price)}</span>
                {fresh.deal.price !== d.price && (
                  <span className={fresh.deal.price < d.price ? 'text-green' : 'text-amber'}>
                    {' '}
                    ({fresh.deal.price < d.price ? '−' : '+'}
                    {money(Math.abs(fresh.deal.price - d.price))})
                  </span>
                )}
                {fresh.deal.price === d.price && ' (bez zmian)'}{' '}
                <button type="button" onClick={() => applyFresh(fresh.deal!)} className="font-semibold text-cyan hover:underline">
                  zaktualizuj plan
                </button>
              </span>
            )}
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
        {/* dzień po dniu */}
        <section aria-labelledby="days-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="days-title" className="text-[20px] font-bold text-ink">
              Dzień po dniu
            </h2>
            {guide && (
              <span className="flex gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => set({ days: autoPlan(days, guide.sights, plan.days) })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan px-3 py-1.5 text-[14px] font-bold text-cyan hover:bg-cyan/10"
                >
                  <WandSparkles size={15} aria-hidden="true" /> Rozłóż atrakcje automatycznie
                </button>
                {plannedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => confirm('Usunąć wszystkie punkty planu?') && set({ days: {} })}
                    className="rounded-lg px-2 py-1.5 text-[14px] font-semibold text-muted hover:text-amber"
                  >
                    Wyczyść
                  </button>
                )}
              </span>
            )}
          </div>
          <ol className="mt-3 space-y-3">
            {days.map((day) => (
              <DayCard
                key={day.date}
                day={day}
                days={days}
                plan={plan}
                guide={guide}
                forecast={forecast.find((f) => f.date === day.date)}
                holidays={holidays.filter((h) => h.date === day.date)}
                planned={plannedHours(day.date)}
                homeMinutes={homeTransfer?.minutes ?? null}
                lat={destAp?.lat ?? null}
                lon={destAp?.lon ?? null}
                tz={d.destination.tz ?? null}
                onItems={(items) => setDay(day.date, items)}
                onMove={(item, to) =>
                  set({
                    days: {
                      ...plan.days,
                      [day.date]: (plan.days[day.date] ?? []).filter((i) => i.id !== item.id),
                      [to]: [...(plan.days[to] ?? []), item],
                    },
                  })
                }
              />
            ))}
          </ol>
        </section>

        {/* panel boczny */}
        <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Szczegóły planu">
          <div className="flex rounded-xl border border-line bg-panel p-1 print:hidden" role="tablist">
            {(
              [
                ['sights', 'Atrakcje', MapPin],
                ['costs', 'Koszty', Wallet],
                ['check', 'Lista', ListChecks],
                ['notes', 'Notatki', NotebookPen],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[14px] font-semibold ${tab === id ? 'bg-panel-3 text-ink' : 'text-muted hover:text-ink'}`}
              >
                <Icon size={14} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          <div className="mt-3 space-y-3">
            {/* atrakcje */}
            <div className={tab === 'sights' ? '' : 'hidden print:hidden'}>
              {!guide ? (
                <p className="rounded-xl border border-line bg-panel p-4 text-[14px] text-ink-2">
                  Dla tego kierunku nie mamy jeszcze przewodnika — dodawaj własne punkty w dniach planu.
                </p>
              ) : (
                <>
                  {street ? (
                    <div className="h-80 overflow-hidden rounded-xl border border-line print:hidden">
                      <Suspense fallback={<div className="size-full animate-pulse bg-panel" />}>
                        <SightsStreetMap
                          points={guide.sights.flatMap((s, i) => {
                            if (s.w?.lat == null || s.w.lon == null) return [];
                            const day = dayOfSight(s.id);
                            const di = day ? days.findIndex((x) => x.date === day) : -1;
                            return [{ id: s.id, label: String(i + 1), name: s.name, lat: s.w.lat, lon: s.w.lon, color: di >= 0 ? DAY_COLORS[di % DAY_COLORS.length] : 'var(--muted)' }];
                          })}
                          routes={days.map((x, di) => ({
                            color: DAY_COLORS[di % DAY_COLORS.length],
                            coords: (plan.days[x.date] ?? []).flatMap((it) => {
                              const s = guide.sights.find((y) => y.id === it.sight);
                              return s?.w?.lat != null && s.w.lon != null ? [[s.w.lat, s.w.lon] as [number, number]] : [];
                            }),
                          }))}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <SightsMap guide={guide} airport={destAp ? { lat: destAp.lat, lon: destAp.lon, code: destAp.code } : undefined} highlight={plannedIds} />
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted print:hidden">
                    <button type="button" onClick={() => setStreet(!street)} className="font-semibold text-cyan hover:underline">
                      {street ? 'Pokaż szkic' : 'Mapa ulic z trasą dni'}
                    </button>
                    {street &&
                      days.map((x, di) => (
                        <span key={x.date} className="inline-flex items-center gap-1">
                          <span className="h-[3px] w-4 rounded" style={{ background: DAY_COLORS[di % DAY_COLORS.length] }} aria-hidden="true" /> dzień {di + 1}
                        </span>
                      ))}
                  </div>
                  <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
                    {guide.sights.map((s, i) => {
                      const on = dayOfSight(s.id);
                      return (
                        <li key={s.id} className="flex gap-3 p-3">
                          {s.w?.img ? (
                            <img src={imgAt(s.w.img, 330)} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg object-cover" />
                          ) : (
                            <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-panel-2 font-mono text-[18px] font-bold text-line-2">{i + 1}</span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-bold leading-tight text-ink">
                              {i + 1}. {s.name}
                            </p>
                            <p className="text-[12px] text-muted">
                              {KIND_LABEL[s.kind]} · {hoursLabel(s.hours)}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{s.text}</p>
                            <div className="mt-1.5">
                              {on ? (
                                <span className="inline-flex items-center gap-2 text-[13px]">
                                  <span className="inline-flex items-center gap-1 font-semibold text-green">
                                    <Check size={13} aria-hidden="true" /> dzień {days.findIndex((x) => x.date === on) + 1}
                                  </span>
                                  <button type="button" onClick={() => removeSightEverywhere(s.id)} className="text-muted hover:text-amber">
                                    usuń z planu
                                  </button>
                                </span>
                              ) : (
                                <label className="inline-flex items-center gap-1.5 text-[13px] text-cyan">
                                  <Plus size={13} aria-hidden="true" />
                                  <span className="sr-only">Dodaj {s.name} do dnia</span>
                                  <select
                                    value=""
                                    onChange={(e) => e.target.value && addToDay(e.target.value, { id: uid(), sight: s.id })}
                                    className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-[13px] font-semibold text-ink"
                                  >
                                    <option value="">dodaj do dnia…</option>
                                    {days.map((x) => (
                                      <option key={x.date} value={x.date}>
                                        dzień {x.index + 1} ({dayShort(x.date)})
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <a href={`?zobacz=${d.destination.code}`} className="mt-2 inline-block text-[14px] font-semibold text-cyan hover:underline">
                    Pełny przewodnik: {city} →
                  </a>
                </>
              )}
            </div>

            {/* koszty */}
            <div className={tab === 'costs' ? 'space-y-3' : 'hidden print:block print:space-y-3'}>
              <CostPanel plan={plan} set={set} cost={cost} co2={co2} />
            </div>

            {/* lista */}
            <div className={tab === 'check' ? '' : 'hidden print:block'}>
              <div className="rounded-xl border border-line bg-panel p-4">
                <h3 className="mb-1 flex items-center gap-2 text-[16px] font-bold text-ink">
                  <ListChecks size={16} className="text-muted" aria-hidden="true" /> Przed wyjazdem
                </h3>
                <p className="mb-2 text-[13px] text-muted">
                  {plan.checked.length} z {checks.length} zrobione
                </p>
                {[...new Set(checks.map((c) => c.group))].map((g) => (
                  <div key={g} className="mt-3">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-muted">{g}</p>
                    <ul className="mt-1 space-y-1">
                      {checks
                        .filter((c) => c.group === g)
                        .map((c) => {
                          const on = plan.checked.includes(c.id);
                          return (
                            <li key={c.id} className="flex items-start gap-2 text-[14px]">
                              <input
                                id={`chk-${c.id}`}
                                type="checkbox"
                                checked={on}
                                onChange={() => set({ checked: on ? plan.checked.filter((x) => x !== c.id) : [...plan.checked, c.id] })}
                                className="mt-1 size-4 accent-[var(--cyan)]"
                              />
                              <label htmlFor={`chk-${c.id}`} className={on ? 'text-muted line-through' : 'text-ink-2'}>
                                {c.text}
                                {c.link && (
                                  <>
                                    {' '}
                                    <a href={c.link.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan no-underline hover:underline">
                                      {c.link.label}
                                    </a>
                                  </>
                                )}
                              </label>
                            </li>
                          );
                        })}
                    </ul>
                  </div>
                ))}
                {holidays.length > 0 && (
                  <div className="mt-4 rounded-lg border border-amber/40 bg-amber/5 p-3 text-[14px] text-ink-2">
                    <p className="flex items-center gap-1.5 font-semibold text-amber">
                      <PartyPopper size={14} aria-hidden="true" /> Święta w czasie pobytu
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {holidays.map((h) => (
                        <li key={h.date + h.name}>
                          {dayShort(h.date)}: {h.name}
                          {h.name !== h.local && <span className="text-muted"> ({h.local})</span>}
                          {h.regional && <span className="text-muted"> — tylko w części kraju</span>}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[12px] text-muted">W święta sklepy, urzędy i część muzeów bywają zamknięte. Źródło: Nager.Date.</p>
                  </div>
                )}
              </div>
            </div>

            {/* notatki */}
            <div className={tab === 'notes' ? '' : plan.notes ? 'hidden print:block' : 'hidden'}>
              <label className="block rounded-xl border border-line bg-panel p-4">
                <span className="mb-1 flex items-center gap-2 text-[16px] font-bold text-ink">
                  <NotebookPen size={16} className="text-muted" aria-hidden="true" /> Notatki
                </span>
                <textarea
                  value={plan.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                  rows={8}
                  placeholder="Numery rezerwacji, adres hotelu, restauracje do sprawdzenia…"
                  className="mt-1 w-full rounded-lg border border-line-2 bg-bg p-2 text-[14px] text-ink outline-none focus:border-cyan print:border-0 print:p-0"
                />
              </label>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

/* ---------- dzień ---------- */

function DayCard({
  day,
  days,
  plan,
  guide,
  forecast,
  holidays,
  planned,
  homeMinutes,
  lat,
  lon,
  tz,
  onItems,
  onMove,
}: {
  day: DayInfo;
  days: DayInfo[];
  plan: Plan;
  guide: RichGuide | null;
  forecast?: ForecastDay;
  holidays: DestHoliday[];
  planned: number;
  homeMinutes: number | null;
  lat: number | null;
  lon: number | null;
  tz: string | null;
  onItems: (items: PlanItem[]) => void;
  onMove: (item: PlanItem, to: string) => void;
}) {
  const d = plan.deal;
  const items = plan.days[day.date] ?? [];
  const [note, setNote] = useState('');
  const sight = (id?: string): RichSight | undefined => guide?.sights.find((s) => s.id === id);
  const sun = lat != null && lon != null ? sunDay(lat, lon, day.date, tz) : null;
  const month = Number(day.date.slice(5, 7)) - 1;
  const over = planned > day.hours + 0.5;
  const ct = d.cityTransfer;
  const offer = plan.hotelIdx != null ? d.hotel?.offers[plan.hotelIdx] : undefined;
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onItems(next);
  };

  const Fixed = ({ icon: Icon, time, children }: { icon: typeof Sun; time?: string | null; children: React.ReactNode }) => (
    <li className="flex items-start gap-3 py-1.5 text-[14px] text-ink-2">
      <span className="w-11 shrink-0 pt-px text-right font-mono text-[13px] tabular-nums text-muted">{time ?? ''}</span>
      <Icon size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </li>
  );

  return (
    <li className="break-inside-avoid overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel-2 px-4 py-2.5">
        <h3 className="text-[16px] font-bold text-ink">
          <span className="font-mono text-[13px] text-cyan">DZIEŃ {day.index + 1}</span> · {dayShort(day.date)}
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
          {forecast ? (
            <span className="inline-flex items-center gap-1" title={`Prognoza: ${weatherLabel(forecast.code).text}`}>
              <WIcon code={forecast.code} /> {forecast.tmax}° / {forecast.tmin}°
              {forecast.rain != null && forecast.rain >= 30 && <span className="text-muted">, deszcz {forecast.rain}%</span>}
            </span>
          ) : d.weather ? (
            <span className="inline-flex items-center gap-1" title="Średnia z ostatnich lat (prognoza pojawi się na 14 dni przed wyjazdem)">
              <Sun size={14} className="text-muted" aria-hidden="true" /> zwykle {Math.round(d.weather.tmax)}°
            </span>
          ) : null}
          {sun?.sunset && (
            <span className="inline-flex items-center gap-1" title="Zachód słońca">
              <Sunset size={14} className="text-muted" aria-hidden="true" /> {sun.sunset}
            </span>
          )}
          {eventsFor(d.destination.code, day.date, day.date).map((e) => (
            <span key={e.name} className="inline-flex items-center gap-1 font-semibold text-cyan" title={e.text}>
              <Ticket size={13} aria-hidden="true" /> {e.name}
            </span>
          ))}
          {holidays.map((h) => (
            <span key={h.name} className="inline-flex items-center gap-1 font-semibold text-amber" title={h.local}>
              <PartyPopper size={13} aria-hidden="true" /> {h.name}
            </span>
          ))}
        </p>
      </div>

      <ul className="px-4 py-2">
        {day.first && (
          <>
            {homeMinutes != null && d.outbound.depTime && (
              <Fixed icon={Route} time={shiftTime(d.outbound.depTime, -120 - homeMinutes)}>
                Wyjazd na lotnisko <span className="font-mono">{d.origin.code}</span> (ok. {homeMinutes} min drogi, na miejscu 2 h przed odlotem)
              </Fixed>
            )}
            <Fixed icon={PlaneTakeoff} time={hhmm(d.outbound.depTime)}>
              Wylot: <span className="font-semibold text-ink">{d.origin.city}</span> (<span className="font-mono">{d.origin.code}</span>)
              {d.outbound.carrier && <>, {d.outbound.carrier}</>}
              {day.date !== d.outbound.date && <> — {dayShort(d.outbound.date)}</>}
            </Fixed>
            <Fixed icon={PlaneLanding} time={hhmm(d.onSite?.arrival ?? d.outbound.arrTime)}>
              Przylot: <span className="font-semibold text-ink">{d.destination.city}</span> (<span className="font-mono">{d.destination.code}</span>){d.onSite?.estimated && ' — godzina orientacyjna'}
            </Fixed>
            {ct && (
              <Fixed icon={Route}>
                Do miasta: {ct.name} do {ct.to}, ok. {ct.minutes} min{' '}
                <a href={`?lotnisko=${ct.airport}${offer?.lat != null ? `&hotel=${offer.lat},${offer.lon}&hn=${encodeURIComponent(offer.name)}` : ''}`} className="font-semibold text-cyan hover:underline print:hidden">
                  trasa
                </a>
              </Fixed>
            )}
            <Fixed icon={BedDouble}>{offer ? <>Zameldowanie: {offer.name}</> : 'Zameldowanie w noclegu (zwykle od 14–15)'}</Fixed>
          </>
        )}

        {items.map((it, i) => {
          const s = sight(it.sight);
          return (
            <li key={it.id} className="group flex items-start gap-3 border-t border-line/60 py-2 first:border-t-0">
              <span className="w-11 shrink-0 pt-0.5 text-right">
                <input
                  type="checkbox"
                  checked={!!it.done}
                  onChange={() => onItems(items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))}
                  aria-label="Zrobione"
                  className="size-4 accent-[var(--green)]"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[15px] font-semibold ${it.done ? 'text-muted line-through' : 'text-ink'}`}>{s ? s.name : it.text}</span>
                {s && (
                  <span className="block text-[12px] text-muted">
                    {KIND_LABEL[s.kind]} · {hoursLabel(s.hours)}
                    {s.tip && <span className="text-ink-2"> · {s.tip}</span>}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-muted print:hidden">
                <button type="button" disabled={i === 0} onClick={() => swap(i, i - 1)} className="rounded p-1 hover:text-ink disabled:opacity-30" aria-label="W górę">
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button type="button" disabled={i === items.length - 1} onClick={() => swap(i, i + 1)} className="rounded p-1 hover:text-ink disabled:opacity-30" aria-label="W dół">
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                {days.length > 1 && (
                  <select
                    value=""
                    onChange={(e) => e.target.value && onMove(it, e.target.value)}
                    aria-label="Przenieś na inny dzień"
                    className="w-9 rounded border border-line bg-panel-2 text-[12px] text-ink-2"
                  >
                    <option value="">⇄</option>
                    {days
                      .filter((x) => x.date !== day.date)
                      .map((x) => (
                        <option key={x.date} value={x.date}>
                          dzień {x.index + 1}
                        </option>
                      ))}
                  </select>
                )}
                <button type="button" onClick={() => onItems(items.filter((x) => x.id !== it.id))} className="rounded p-1 hover:text-amber" aria-label="Usuń">
                  <X size={14} aria-hidden="true" />
                </button>
              </span>
            </li>
          );
        })}

        {day.last && d.inbound && (
          <>
            <Fixed icon={BedDouble}>Wymeldowanie{offer ? ` — ${offer.name}` : ''} (zwykle do 10–11; bagaż można zostawić w recepcji)</Fixed>
            <Fixed icon={Route} time={shiftTime(d.onSite?.departure ?? d.inbound.depTime, -120 - (ct?.minutes ?? 40))}>
              Najpóźniej wyjazd na lotnisko {d.returnFrom ? <span className="font-mono">{d.returnFrom.code}</span> : ''}
            </Fixed>
            <Fixed icon={PlaneTakeoff} time={hhmm(d.inbound.depTime)}>
              Wylot do domu: {d.returnTo?.city ?? d.origin.city} (<span className="font-mono">{d.returnTo?.code ?? d.origin.code}</span>)
            </Fixed>
            {d.inbound.arrTime && (
              <Fixed icon={PlaneLanding} time={hhmm(d.inbound.arrTime)}>
                Przylot: {d.returnTo?.city ?? d.origin.city}
              </Fixed>
            )}
          </>
        )}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2 print:hidden">
        <span className={`text-[12px] ${over ? 'font-semibold text-amber' : 'text-muted'}`}>
          {day.hours > 0 && planned === 0 ? (
            <>Wolne ok. {day.hours} h na zwiedzanie</>
          ) : day.hours > 0 ? (
            <>
              Zaplanowane ok. {(Math.round(planned * 2) / 2).toLocaleString('pl-PL')} h z ok. {day.hours} h na zwiedzanie
              {over && ' — za dużo jak na ten dzień'}
            </>
          ) : (
            'Dzień podróży — bez czasu na zwiedzanie'
          )}
        </span>
        <form
          className="ml-auto flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!note.trim()) return;
            onItems([...items, { id: uid(), text: note.trim() }]);
            setNote('');
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Własny punkt, np. kolacja"
            aria-label={`Dodaj własny punkt do dnia ${day.index + 1}`}
            className="h-8 w-44 rounded-md border border-line bg-bg px-2 text-[13px] text-ink outline-none focus:border-cyan"
          />
          <button type="submit" className="grid size-8 place-items-center rounded-md border border-line text-cyan hover:border-cyan" aria-label="Dodaj">
            <Plus size={14} aria-hidden="true" />
          </button>
        </form>
      </div>
      {day.hours >= 2 && items.length === 0 && guide && (
        <p className="border-t border-line px-4 py-2 text-[12px] text-muted print:hidden">
          Pusty dzień — dodaj atrakcje z panelu obok albo użyj „Rozłóż atrakcje automatycznie”. Zwykle w {['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'][month]} jest tu {d.weather ? `${Math.round(d.weather.tmax)}°C` : 'różnie'}.
        </p>
      )}
    </li>
  );
}

/* ---------- koszty ---------- */

function CostPanel({ plan, set, cost, co2 }: { plan: Plan; set: (p: Partial<Plan>) => void; cost: ReturnType<typeof planCost>; co2: number | null }) {
  const d = plan.deal;
  const offers = d.hotel?.offers ?? [];
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [per, setPer] = useState(true);
  return (
    <>
      <div className="rounded-xl border border-line bg-panel p-4">
        <h3 className="mb-2 flex items-center gap-2 text-[16px] font-bold text-ink">
          <Wallet size={16} className="text-muted" aria-hidden="true" /> Koszty
        </h3>
        <div className="mb-3 flex flex-wrap gap-3 text-[14px] print:hidden">
          <label className="flex items-center gap-1.5 text-muted">
            Osoby
            <select value={plan.people} onChange={(e) => set({ people: Number(e.target.value) })} className="h-8 rounded-md border border-line bg-panel-2 px-1.5 font-semibold text-ink">
              {[1, 2, 3, 4].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-muted">
            Bagaż
            <select value={plan.bag} onChange={(e) => set({ bag: e.target.value as Plan['bag'] })} className="h-8 rounded-md border border-line bg-panel-2 px-1.5 font-semibold text-ink">
              {BAG_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[14px] text-ink-2">
          {cost.rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="min-w-0 truncate">
                {r.label}
                {r.estimate && <span className="text-muted"> (ok.)</span>}
              </dt>
              <dd className="text-right tabular-nums">{money(r.perPerson)}</dd>
            </div>
          ))}
          {cost.extras.map((e, i) => (
            <div key={i} className="contents">
              <dt className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{e.label}</span>
                <button
                  type="button"
                  onClick={() => set({ extras: plan.extras.filter((_, j) => j !== i) })}
                  className="text-muted hover:text-amber print:hidden"
                  aria-label={`Usuń ${e.label}`}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </dt>
              <dd className="text-right tabular-nums">{money(e.total / plan.people)}</dd>
            </div>
          ))}
          <dt className="mt-1 border-t border-line pt-1 font-semibold text-ink">Na osobę</dt>
          <dd className="mt-1 border-t border-line pt-1 text-right font-bold text-ink tabular-nums">{money(cost.perPerson)}</dd>
          <dt className="font-semibold text-ink">Razem ({plan.people} {plan.people === 1 ? 'osoba' : 'osoby'})</dt>
          <dd className="text-right font-bold text-ink tabular-nums">{money(cost.total)}</dd>
        </dl>
        <form
          className="mt-3 flex flex-wrap items-center gap-1.5 print:hidden"
          onSubmit={(e) => {
            e.preventDefault();
            const v = Number(amount.replace(',', '.'));
            if (!label.trim() || !Number.isFinite(v) || v <= 0) return;
            set({ extras: [...plan.extras, { id: uid(), label: label.trim(), amount: v, perPerson: per }] });
            setLabel('');
            setAmount('');
          }}
        >
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Np. bilety do muzeów" aria-label="Nazwa kosztu" className="h-8 min-w-0 flex-1 rounded-md border border-line bg-bg px-2 text-[13px] text-ink outline-none focus:border-cyan" />
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="zł" aria-label="Kwota w złotych" className="h-8 w-16 rounded-md border border-line bg-bg px-2 text-[13px] text-ink outline-none focus:border-cyan" />
          <select value={per ? '1' : '0'} onChange={(e) => setPer(e.target.value === '1')} aria-label="Na osobę czy za grupę" className="h-8 rounded-md border border-line bg-panel-2 px-1 text-[13px] text-ink">
            <option value="1">/os.</option>
            <option value="0">razem</option>
          </select>
          <button type="submit" className="grid size-8 place-items-center rounded-md border border-line text-cyan hover:border-cyan" aria-label="Dodaj koszt">
            <Plus size={14} aria-hidden="true" />
          </button>
        </form>
        {co2 && (
          <p className="mt-3 flex items-start gap-1.5 text-[13px] text-muted">
            <Leaf size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            Loty: ok. {co2} kg CO₂ na osobę — tyle co ok. {carKmEquivalent(co2).toLocaleString('pl-PL')} km autem. Szacunek z odległości (ok. 90 g na
            pasażerokilometr).
          </p>
        )}
      </div>

      {offers.length > 0 && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="mb-2 flex items-center gap-2 text-[16px] font-bold text-ink">
            <BedDouble size={16} className="text-muted" aria-hidden="true" /> Nocleg
          </h3>
          <p className="mb-2 text-[13px] text-muted">
            {d.hotel?.exact ? 'Ceny na Twoje daty' : 'Ceny orientacyjne z innych terminów'} za cały pobyt, pokój 2-osobowy ({Math.ceil(plan.people / 2)}{' '}
            {Math.ceil(plan.people / 2) === 1 ? 'pokój' : 'pokoje'}).
          </p>
          <ul className="space-y-1">
            {offers.map((o, i) => (
              <li key={o.name}>
                <label className={`flex cursor-pointer items-start gap-2 rounded-lg p-2 text-[14px] ${plan.hotelIdx === i ? 'bg-panel-3' : 'hover:bg-panel-2'}`}>
                  <input type="radio" name="hotel" checked={plan.hotelIdx === i} onChange={() => set({ hotelIdx: i })} className="mt-1 accent-[var(--cyan)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{o.name}</span>
                    <span className="text-[12px] text-muted">
                      {o.rating != null && <>★ {o.rating.toLocaleString('pl-PL')} · </>}
                      {money(o.nightly)} / noc
                    </span>
                  </span>
                  <span className="text-right font-semibold tabular-nums text-ink">{money(o.total)}</span>
                </label>
              </li>
            ))}
            <li>
              <label className={`flex cursor-pointer items-center gap-2 rounded-lg p-2 text-[14px] ${plan.hotelIdx == null ? 'bg-panel-3' : 'hover:bg-panel-2'}`}>
                <input type="radio" name="hotel" checked={plan.hotelIdx == null} onChange={() => set({ hotelIdx: null })} className="accent-[var(--cyan)]" />
                <span className="text-ink-2">Nocleg we własnym zakresie (nie liczę)</span>
              </label>
            </li>
          </ul>
          {plan.hotelIdx != null && offers[plan.hotelIdx] && (
            <a href={offers[plan.hotelIdx].url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-semibold text-cyan hover:underline print:hidden">
              <Copy size={13} aria-hidden="true" /> Rezerwuj: {offers[plan.hotelIdx].name}
            </a>
          )}
        </div>
      )}
      {!offers.length && d.hotelLinks.length > 0 && (
        <div className="rounded-xl border border-line bg-panel p-4 text-[14px] text-ink-2">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <Coins size={15} className="text-muted" aria-hidden="true" /> Nocleg
          </p>
          <p className="mt-1">Nie znamy cen hoteli na ten termin. Szukaj z datami pobytu:</p>
          <p className="mt-1 flex flex-wrap gap-3">
            {d.hotelLinks.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan hover:underline">
                {l.label}
              </a>
            ))}
          </p>
        </div>
      )}
    </>
  );
}

/* ====================================================================== */
/* Weekend w ciemno                                                       */
/* ====================================================================== */

const nextWeekends = (n: number) => {
  const out: { thu: string; mon: string; label: string }[] = [];
  let d = todayPL();
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 4) d = addDays(d, 1);
  if (d <= addDays(todayPL(), 1)) d = addDays(d, 7);
  for (let i = 0; i < n; i++, d = addDays(d, 7)) out.push({ thu: d, mon: addDays(d, 4), label: `${dm(addDays(d, 1))}–${dm(addDays(d, 3))}` });
  return out;
};

function SurpriseWeekend({ origins, settings, onPlan }: { origins: string[]; settings: ReturnType<typeof useTrip>['settings']; onPlan: (d: Deal) => void }) {
  const weekends = useMemo(() => nextWeekends(10), []);
  const [wk, setWk] = useState(0);
  const [budget, setBudget] = useState(1200);
  const [picks, setPicks] = useState<{ d: Deal; img?: string; sights: string[] }[] | null>(null);
  const [busy, setBusy] = useState(false);

  const draw = async () => {
    setBusy(true);
    const w = weekends[wk];
    const f: Filters = { ...BASE_FILTERS, origins, from: w.thu, to: addDays(w.thu, 2), minNights: 1, maxNights: 4, budget, perRoute: 1, limit: 300, allDates: true };
    try {
      const r = await fetchDeals(f, settings);
      const pool = r.deals.filter((d) => d.inbound && d.inbound.date <= w.mon && d.inbound.date >= addDays(w.thu, 2));
      // losowanie ważone: tańsze i z większą liczbą dni zwiedzania częściej
      const chosen: Deal[] = [];
      const left = [...pool];
      while (chosen.length < 3 && left.length) {
        const wts = left.map((d) => (d.onSite?.days ?? 1) / (d.cost?.total ?? d.price));
        let x = Math.random() * wts.reduce((a, b) => a + b, 0);
        const i = Math.max(0, wts.findIndex((v) => (x -= v) < 0));
        const pick = left.splice(i, 1)[0];
        chosen.push(pick);
        for (let j = left.length - 1; j >= 0; j--) if (left[j].destination.city === pick.destination.city) left.splice(j, 1);
      }
      const [g, wiki] = await Promise.all([import('../../../shared/sights/index'), import('../../../shared/sights/wiki')]);
      setPicks(
        chosen.map((d) => {
          const guide = g.guideFor(d.destination.code);
          return { d, img: guide ? imgAt(wiki.wikiInfo(guide.code)?.img, 500) : undefined, sights: guide?.sights.slice(0, 3).map((s) => s.name) ?? [] };
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl border border-line bg-panel p-4 sm:p-5" aria-labelledby="surprise">
      <h2 id="surprise" className="text-[19px] font-bold text-ink">
        Weekend w ciemno
      </h2>
      <p className="mt-0.5 text-[14px] text-ink-2">Podaj budżet i weekend — wylosujemy trzy wyjazdy, które się w nim mieszczą (loty, dojazdy, nocleg), z planem gotowym jednym kliknięciem.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-[14px]">
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-muted">Weekend</span>
          <select value={wk} onChange={(e) => setWk(Number(e.target.value))} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink">
            {weekends.map((w, i) => (
              <option key={w.thu} value={i}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-muted">Budżet na osobę</span>
          <select value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="h-10 rounded-lg border border-line-2 bg-bg px-2 text-ink">
            {[600, 800, 1000, 1200, 1500, 2000, 3000].map((b) => (
              <option key={b} value={b}>
                do {money(b)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={draw} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-cyan px-4 font-bold text-bg hover:brightness-110 disabled:opacity-50">
          <WandSparkles size={16} aria-hidden="true" /> {busy ? 'Losuję…' : picks ? 'Losuj jeszcze raz' : 'Losuj'}
        </button>
      </div>
      {picks && !picks.length && <p className="mt-3 text-ink-2">Nic nie mieści się w tym budżecie w ten weekend — spróbuj wyższego budżetu albo innego weekendu.</p>}
      {picks && picks.length > 0 && (
        <ul className="mt-4 grid gap-3 md:grid-cols-3">
          {picks.map(({ d, img, sights }) => (
            <li key={d.id} className="overflow-hidden rounded-xl border border-line bg-panel-2">
              <div className="relative h-32 bg-panel-3">
                {img && <img src={img} alt="" className="absolute inset-0 size-full object-cover opacity-80" loading="lazy" />}
                <span className="absolute inset-0 bg-gradient-to-t from-panel-2 to-transparent" aria-hidden="true" />
                <span className="absolute bottom-2 left-3 text-[20px] font-extrabold text-ink">
                  {d.destination.city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>
                </span>
              </div>
              <div className="p-3 text-[14px]">
                <p className="text-ink-2">
                  {dayShort(d.outbound.date)} {hhmm(d.outbound.depTime)} – {d.inbound && dayShort(d.inbound.date)} · z <span className="font-mono">{d.origin.code}</span>
                </p>
                <p className="mt-0.5 text-[13px] text-muted">{sights.join(' · ')}</p>
                <p className="mt-2 flex items-center justify-between">
                  <span>
                    <span className="text-[19px] font-extrabold text-ink">{money(d.cost?.total ?? d.price)}</span>
                    <span className="text-[12px] text-muted"> / os., wszystko</span>
                  </span>
                  <button type="button" onClick={() => onPlan(d)} className="inline-flex items-center gap-1 rounded-lg border border-cyan px-2.5 py-1 text-[13px] font-bold text-cyan hover:bg-cyan/10">
                    <Route size={13} aria-hidden="true" /> Zaplanuj
                  </button>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
