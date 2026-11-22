/**
 * Podstrona „Wycieczki” (?wycieczki):
 * - Kilka miast: KTW → A → B (→ C) → KRK z lotami między miastami (gotowe pomysły albo wybrane miasta),
 * - Razem ze znajomymi (?wycieczki=razem): każdy leci ze swojego lotniska, spotykacie się w tych samych dniach.
 * Liczone w przeglądarce na danych z data/pairs.json (loty między kierunkami) i data/lot-hunter.json.
 */
import { useEffect, useMemo, useState } from 'react';
import { Plus, Sun, Users, Waypoints, X } from 'lucide-react';
import { fetchDayTrips, fetchMeetUp, fetchMeta, fetchTrips, type ChainLeg, type DayTrip, type GeoAirport, type Itinerary, type MeetUp, type Meta } from '../lib/api';
import { dayShort, flagEmoji, money, monthLabel, nightsLabel, time } from '../lib/format';
import { addDays, todayPL } from '../../../shared/dates';
import { SiteHeader } from './SiteHeader';
import { Segmented } from './Filters';

type Tab = 'chain' | 'meet' | 'day';

const chip = (on: boolean) =>
  `inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[14px] font-semibold ${
    on ? 'border-cyan-dim bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'
  }`;
const select = 'h-9 rounded-lg border border-line bg-panel-2 px-2 text-[15px] font-semibold text-ink';

function useNames(meta: Meta | null) {
  return useMemo(() => {
    const m = new Map<string, GeoAirport>();
    for (const a of [...(meta?.origins ?? []), ...(meta?.destinations ?? []), ...(meta?.viaDestinations ?? [])]) if (!m.has(a.code)) m.set(a.code, a);
    return m;
  }, [meta]);
}

/** Najbliższe miesiące (YYYY-MM) do wyboru. */
const nextMonths = (n: number) => {
  const t = todayPL();
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1 + i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

const NIGHTS: { id: string; label: string; min: number; max: number }[] = [
  { id: '1-2', label: '1–2 noce', min: 1, max: 2 },
  { id: '2-3', label: '2–3 noce', min: 2, max: 3 },
  { id: '2-4', label: '2–4 noce', min: 2, max: 4 },
  { id: '3-5', label: '3–5 nocy', min: 3, max: 5 },
  { id: '4-7', label: '4–7 nocy', min: 4, max: 7 },
];

export default function TripsPage() {
  const params = new URLSearchParams(location.search);
  const [tab, setTab] = useState<Tab>(params.get('wycieczki') === 'razem' ? 'meet' : params.get('wycieczki') === 'dzien' ? 'day' : 'chain');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchMeta().then(setMeta, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    document.title =
      tab === 'meet' ? 'Razem ze znajomymi z innych miast — Lot Hunter' : tab === 'day' ? 'Jednodniowe wypady samolotem — Lot Hunter' : 'Wycieczka po kilku miastach — Lot Hunter';
    const u = new URL(location.href);
    u.search = tab === 'meet' ? '?wycieczki=razem' : tab === 'day' ? '?wycieczki=dzien' : '?wycieczki';
    history.replaceState(null, '', u);
  }, [tab]);

  return (
    <div className="min-h-dvh">
      <SiteHeader current="trips" />
      <main className="mx-auto max-w-5xl px-4 pb-14 pt-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Wycieczki</h1>
            <p className="mt-1 max-w-2xl text-[15px] text-ink-2">
              {tab === 'chain'
                ? 'Kilka miast w jednej podróży: przylot do jednego, przelot tanimi liniami do kolejnego, powrót z ostatniego.'
                : tab === 'day'
                  ? 'Wylot rano, powrót wieczorem tego samego dnia: bez hotelu, z samym plecakiem, w sobotę nawet bez urlopu.'
                  : 'Znajomi z innych miast: każdy leci ze swojego lotniska, a spotykacie się na miejscu w tych samych dniach.'}
            </p>
          </div>
          <Segmented
            label="Rodzaj wycieczki"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'chain', label: <span className="flex items-center gap-1.5"><Waypoints size={14} aria-hidden="true" />Kilka miast</span> },
              { value: 'meet', label: <span className="flex items-center gap-1.5"><Users size={14} aria-hidden="true" />Razem ze znajomymi</span> },
              { value: 'day', label: <span className="flex items-center gap-1.5"><Sun size={14} aria-hidden="true" />Jeden dzień</span> },
            ]}
          />
        </div>
        {error && (
          <p className="mt-5 rounded-lg border border-amber/40 bg-amber/10 p-4 text-ink" role="alert">
            Nie udało się wczytać danych: {error}
          </p>
        )}
        {tab === 'chain' ? <ChainView meta={meta} /> : tab === 'day' ? <DayView meta={meta} /> : <MeetView meta={meta} />}
      </main>
    </div>
  );
}

/* ---------- kilka miast ---------- */

function LegRow({ l, names }: { l: ChainLeg; names: Map<string, GeoAirport> }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-[14px]">
      <span className="min-w-0">
        <span className="font-semibold text-ink">{dayShort(l.date)}</span>{' '}
        <span className="text-ink-2">
          {names.get(l.from)?.city ?? l.from} <span className="font-mono text-[12px] text-muted">{l.from}</span> →{' '}
          {names.get(l.to)?.city ?? l.to} <span className="font-mono text-[12px] text-muted">{l.to}</span>
        </span>
        {time(l.depTime) && <span className="text-muted"> {time(l.depTime)}–{time(l.arrTime)}</span>}
      </span>
      <span className="flex items-baseline gap-2">
        <span className="font-semibold tabular-nums text-ink">{money(l.price)}</span>
        {l.link && (
          <a href={l.link} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-cyan hover:underline">
            rezerwuj
          </a>
        )}
      </span>
    </li>
  );
}

function ItineraryCard({ it, names, onPick }: { it: Itinerary; names: Map<string, GeoAirport>; onPick?: () => void }) {
  return (
    <li className="rounded-xl border border-line bg-panel p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[17px] font-bold text-ink">
          {it.stops.map((c, i) => (
            <span key={c}>
              {i > 0 && <span className="text-muted"> → </span>}
              {names.get(c)?.city ?? c} <span aria-hidden="true">{flagEmoji(names.get(c)?.countryCode ?? '')}</span>
              <span className="ml-1 text-[13px] font-normal text-muted">{nightsLabel(it.nights[i])}</span>
            </span>
          ))}
        </p>
        <p className="text-right">
          <span className="text-[20px] font-extrabold tabular-nums text-ink">{money(it.total)}</span>
          <span className="block text-[12px] text-muted">{it.legs.length} loty za osobę</span>
        </p>
      </div>
      <ol className="mt-1 divide-y divide-line">
        {it.legs.map((l) => (
          <LegRow key={`${l.from}-${l.to}-${l.date}`} l={l} names={names} />
        ))}
      </ol>
      {onPick && (
        <button type="button" onClick={onPick} className="mt-2 text-[13px] font-semibold text-cyan hover:underline">
          Inne terminy dla tych miast
        </button>
      )}
    </li>
  );
}

function OriginChips({ meta, value, onChange }: { meta: Meta | null; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(meta?.origins ?? []).map((o) => {
        const on = value.includes(o.code);
        return (
          <button
            key={o.code}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.code) : [...value, o.code])}
            className={chip(on)}
            title={o.far ? `Dojazd pociągiem do ${o.city}` : undefined}
          >
            {o.city} <span className="font-mono text-[12px] text-muted">{o.code}</span>
          </button>
        );
      })}
    </div>
  );
}

function ChainView({ meta }: { meta: Meta | null }) {
  const names = useNames(meta);
  const [origins, setOrigins] = useState<string[]>(['KTW', 'KRK']);
  const [stops, setStops] = useState<string[]>([]);
  const [nights, setNights] = useState('2-4');
  const [month, setMonth] = useState('');
  const [anyOrder, setAnyOrder] = useState(true);
  const [res, setRes] = useState<{ ideas: Itinerary[]; results: Itinerary[]; cities: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [add, setAdd] = useState('');

  useEffect(() => {
    if (!meta || !origins.length) return;
    let live = true;
    const n = NIGHTS.find((x) => x.id === nights)!;
    setBusy(true);
    fetchTrips({
      origins,
      mixAirports: true,
      stops,
      anyOrder,
      minNights: n.min,
      maxNights: n.max,
      ...(month ? { from: `${month}-01`, to: monthEnd(month) } : {}),
    })
      .then((r) => live && (setRes(r), setErr(null)))
      .catch((e: Error) => live && setErr(e.message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [meta, origins, stops, nights, month, anyOrder]);

  const cityOptions = useMemo(
    () =>
      (res?.cities ?? [])
        .filter((c) => !stops.includes(c) && names.has(c))
        .sort((a, b) => names.get(a)!.city.localeCompare(names.get(b)!.city, 'pl')),
    [res?.cities, stops, names],
  );
  const pairsAge = meta?.pairsAt ? Math.round((Date.now() - Date.parse(meta.pairsAt)) / 3600e3) : null;

  return (
    <section className="mt-5 space-y-4">
      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <div>
          <p className="mb-1.5 text-[13px] text-muted">Wylot i powrót (dowolne z wybranych)</p>
          <OriginChips meta={meta} value={origins} onChange={setOrigins} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            W każdym mieście
            <select value={nights} onChange={(e) => setNights(e.target.value)} className={select}>
              {NIGHTS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Początek wycieczki
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={select}>
              <option value="">najbliższe 3 miesiące</option>
              {nextMonths(3).map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] text-muted">Miasta (2–3); bez wyboru pokazujemy gotowe pomysły</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {stops.map((c, i) => (
              <span key={c} className={chip(true)}>
                {i + 1}. {names.get(c)?.city ?? c}
                <button type="button" onClick={() => setStops(stops.filter((x) => x !== c))} aria-label={`Usuń ${names.get(c)?.city ?? c}`}>
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            ))}
            {stops.length < 3 && (
              <label className="inline-flex items-center gap-1.5">
                <Plus size={14} className="text-muted" aria-hidden="true" />
                <span className="sr-only">Dodaj miasto</span>
                <select
                  value={add}
                  onChange={(e) => {
                    if (e.target.value) setStops([...stops, e.target.value]);
                    setAdd('');
                  }}
                  className={`${select} max-w-[14rem]`}
                >
                  <option value="">dodaj miasto…</option>
                  {cityOptions.map((c) => (
                    <option key={c} value={c}>
                      {names.get(c)!.city} ({names.get(c)!.country})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {stops.length > 1 && (
              <label className="ml-1 flex items-center gap-1.5 text-[14px] text-ink-2">
                <input type="checkbox" className="size-4 accent-[var(--cyan)]" checked={anyOrder} onChange={(e) => setAnyOrder(e.target.checked)} />
                dowolna kolejność
              </label>
            )}
          </div>
        </div>
      </div>

      {err && <p className="text-ink-2">Nie udało się policzyć wycieczek: {err}</p>}
      {busy && !res && <div className="h-40 animate-pulse rounded-xl bg-panel" />}
      {res && stops.length === 1 && <p className="text-ink-2">Dodaj drugie miasto — z {names.get(stops[0])?.city} polecisz dalej tanimi liniami.</p>}
      {res && stops.length >= 2 && (
        <>
          <h2 className="text-[17px] font-bold text-ink">
            {res.results.length ? `Najtańsze terminy (${res.results.length})` : 'Brak połączeń w tym układzie'}
          </h2>
          {!res.results.length && (
            <p className="text-ink-2">Spróbuj innej liczby nocy, innego miesiąca albo dowolnej kolejności miast. Nie każda para miast ma lot bezpośredni.</p>
          )}
          <ul className={`space-y-3 ${busy ? 'opacity-60' : ''}`}>
            {res.results.map((it) => (
              <ItineraryCard key={it.legs.map((l) => l.date).join()} it={it} names={names} />
            ))}
          </ul>
        </>
      )}
      {res && stops.length === 0 && (
        <>
          <h2 className="text-[17px] font-bold text-ink">Gotowe pomysły: dwa miasta, najtaniej</h2>
          <ul className={`grid gap-3 md:grid-cols-2 ${busy ? 'opacity-60' : ''}`}>
            {res.ideas.map((it) => (
              <ItineraryCard key={it.stops.join()} it={it} names={names} onPick={() => setStops(it.stops)} />
            ))}
          </ul>
        </>
      )}
      <p className="text-[13px] text-muted">
        Każdy lot to osobny bilet (Ryanair) — ceny za osobę, bez bagażu rejestrowanego. Loty między miastami sprawdzamy raz na dobę
        {pairsAge != null ? ` (ostatnio ${pairsAge} h temu)` : ''} na najbliższe 3 miesiące, do ok. 1600 km.
      </p>
    </section>
  );
}

/* ---------- razem ze znajomymi ---------- */

function MeetView({ meta }: { meta: Meta | null }) {
  const names = useNames(meta);
  const [groups, setGroups] = useState<string[][]>([['KTW', 'KRK'], ['WRO']]);
  const [nights, setNights] = useState('2-4');
  const [month, setMonth] = useState('');
  const [country, setCountry] = useState('');
  const [res, setRes] = useState<MeetUp[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!meta || groups.some((g) => !g.length)) return;
    let live = true;
    const n = NIGHTS.find((x) => x.id === nights)!;
    setBusy(true);
    fetchMeetUp({
      groups,
      minNights: n.min,
      maxNights: n.max,
      ...(month ? { from: `${month}-01`, to: monthEnd(month) } : { to: addDays(todayPL(), 120) }),
      ...(country ? { countries: [country] } : {}),
    })
      .then((r) => live && (setRes(r), setErr(null)))
      .catch((e: Error) => live && setErr(e.message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [meta, groups, nights, month, country]);

  return (
    <section className="mt-5 space-y-4">
      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        {groups.map((g, i) => (
          <div key={i}>
            <p className="mb-1.5 flex items-center gap-2 text-[13px] text-muted">
              Osoba {i + 1} leci z
              {groups.length > 2 && (
                <button type="button" onClick={() => setGroups(groups.filter((_, j) => j !== i))} className="text-muted hover:text-ink" aria-label={`Usuń osobę ${i + 1}`}>
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </p>
            <OriginChips meta={meta} value={g} onChange={(v) => setGroups(groups.map((x, j) => (j === i ? v : x)))} />
          </div>
        ))}
        {groups.length < 4 && (
          <button type="button" onClick={() => setGroups([...groups, ['KRK']])} className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-cyan hover:underline">
            <Plus size={14} aria-hidden="true" /> Dodaj osobę z innego miasta
          </button>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Na miejscu
            <select value={nights} onChange={(e) => setNights(e.target.value)} className={select}>
              {NIGHTS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Kiedy
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={select}>
              <option value="">najbliższe 4 miesiące</option>
              {nextMonths(6).map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Kraj
            <select value={country} onChange={(e) => setCountry(e.target.value)} className={select}>
              <option value="">dowolny</option>
              {(meta?.countries ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {err && <p className="text-ink-2">Nie udało się policzyć: {err}</p>}
      {busy && !res && <div className="h-40 animate-pulse rounded-xl bg-panel" />}
      {res && (
        <>
          <h2 className="text-[17px] font-bold text-ink">
            {res.length ? `Gdzie spotkać się najtaniej (${res.length} kierunków)` : 'Brak wspólnych kierunków'}
          </h2>
          {!res.length && <p className="text-ink-2">Spróbuj innego miesiąca, długości pobytu albo dodaj lotniska poszczególnym osobom.</p>}
          <ul className={`space-y-3 ${busy ? 'opacity-60' : ''}`}>
            {res.map((m) => (
              <li key={m.dest} className="rounded-xl border border-line bg-panel p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[17px] font-bold text-ink">
                    {names.get(m.dest)?.city ?? m.dest} <span aria-hidden="true">{flagEmoji(names.get(m.dest)?.countryCode ?? '')}</span>
                    <span className="ml-2 text-[14px] font-normal text-ink-2">
                      {dayShort(m.outDate)} – {dayShort(m.backDate)}, {nightsLabel(m.nights)}
                    </span>
                  </p>
                  <p className="text-right">
                    <span className="text-[20px] font-extrabold tabular-nums text-ink">{money(m.total)}</span>
                    <span className="block text-[12px] text-muted">razem za {m.parts.length} os.</span>
                  </p>
                </div>
                <ul className="mt-1 divide-y divide-line">
                  {m.parts.map((p, i) => (
                    <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-[14px]">
                      <span className="text-ink-2">
                        <span className="font-semibold text-ink">Osoba {i + 1}</span>: z {names.get(p.origin)?.city ?? p.origin}
                        {p.backTo !== p.origin && `, powrót do ${names.get(p.backTo)?.city ?? p.backTo}`}
                        {time(p.out.arrTime) && <span className="text-muted"> · przylot {time(p.out.arrTime)}</span>}
                      </span>
                      <span className="flex items-baseline gap-2">
                        <span className="font-semibold tabular-nums text-ink">{money(p.price)}</span>
                        {p.out.link && (
                          <a href={p.out.link} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-cyan hover:underline">
                            tam
                          </a>
                        )}
                        {p.back.link && (
                          <a href={p.back.link} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-cyan hover:underline">
                            powrót
                          </a>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-[13px] text-muted">
        Ceny lotów tam i z powrotem za osobę, bez bagażu. Ten sam dzień przylotu i wylotu dla wszystkich; każdy leci najtańszym
        lotem z któregoś ze swoich lotnisk. Dojazd na lotnisko (np. pociągiem do Wiednia) nie jest wliczony.
      </p>
    </section>
  );
}

/* ---------- jednodniowe wypady ---------- */

const hm = (h: number) => `${Math.floor(h)} h${h % 1 >= 0.5 ? ' 30 min' : ''}`;

function DayView({ meta }: { meta: Meta | null }) {
  const names = useNames(meta);
  const [origins, setOrigins] = useState<string[]>(['KTW', 'KRK']);
  const [minHours, setMinHours] = useState(5);
  const [weekend, setWeekend] = useState(false);
  const [month, setMonth] = useState('');
  const [res, setRes] = useState<DayTrip[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!meta || !origins.length) return;
    let live = true;
    setBusy(true);
    fetchDayTrips({ origins, mixAirports: true, minHours, weekendOnly: weekend, ...(month ? { from: `${month}-01`, to: monthEnd(month) } : {}) })
      .then((r) => live && (setRes(r), setErr(null)))
      .catch((e: Error) => live && setErr(e.message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [meta, origins, minHours, weekend, month]);

  // najtańszy wypad do każdego miasta, potem kolejne terminy po rozwinięciu
  const best = useMemo(() => {
    const seen = new Set<string>();
    return (res ?? []).filter((t) => (seen.has(t.dest) ? false : (seen.add(t.dest), true)));
  }, [res]);
  const shown = all ? res ?? [] : best;

  return (
    <section className="mt-5 space-y-4">
      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <div>
          <p className="mb-1.5 text-[13px] text-muted">Wylot i powrót (dowolne z wybranych)</p>
          <OriginChips meta={meta} value={origins} onChange={setOrigins} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            W mieście co najmniej
            <select value={minHours} onChange={(e) => setMinHours(Number(e.target.value))} className={select}>
              {[4, 5, 6, 8].map((h) => (
                <option key={h} value={h}>
                  {h} godzin
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-muted">
            Kiedy
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={select}>
              <option value="">najbliższe pół roku</option>
              {nextMonths(6).map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-9 items-center gap-1.5 text-[14px] text-ink-2">
            <input type="checkbox" className="size-4 accent-[var(--cyan)]" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} />
            tylko sobota i niedziela
          </label>
        </div>
      </div>

      {err && <p className="text-ink-2">Nie udało się policzyć wypadów: {err}</p>}
      {busy && !res && <div className="h-40 animate-pulse rounded-xl bg-panel" />}
      {res && !res.length && (
        <p className="text-ink-2">Brak wypadów z powrotem tego samego dnia przy tych ustawieniach — spróbuj krócej w mieście albo innego miesiąca.</p>
      )}
      {res && res.length > 0 && (
        <>
          <p className="text-[14px] text-muted">
            {all ? `${res.length} wypadów` : `${best.length} miast`} · ceny biletów na osobę, z bagażem podręcznym (mały plecak). Czas w mieście liczymy od
            godziny po przylocie do 1,5 h przed odlotem.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {shown.map((t) => {
              const a = names.get(t.dest);
              return (
                <li key={`${t.dest}-${t.date}-${t.out.from}-${t.back.to}`} className="rounded-xl border border-line bg-panel p-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[17px] font-bold text-ink">
                      {a?.city ?? t.dest} <span aria-hidden="true">{flagEmoji(a?.countryCode ?? '')}</span>
                    </p>
                    <p className="text-[19px] font-extrabold tabular-nums text-cyan">{money(t.price)}</p>
                  </div>
                  <p className="text-[14px] text-ink-2">
                    <span className="font-semibold text-ink">{dayShort(t.date)}</span> · w mieście ok. <span className="font-semibold text-ink">{hm(t.hours)}</span>
                    {t.transfer != null && <span className="text-muted"> · dojazd z lotniska tam i z powrotem ok. {money(t.transfer)}</span>}
                  </p>
                  <ul className="mt-1.5 divide-y divide-line">
                    <LegRow l={{ ...t.out, link: t.out.link }} names={names} />
                    <LegRow l={{ ...t.back, link: t.back.link }} names={names} />
                  </ul>
                  <a href={`?zobacz=${t.dest}`} className="mt-1 inline-block text-[13px] font-semibold text-cyan hover:underline">
                    Co zobaczyć w jeden dzień
                  </a>
                </li>
              );
            })}
          </ul>
          {res.length > best.length && (
            <button type="button" onClick={() => setAll(!all)} className={chip(all)}>
              {all ? 'Tylko najtańszy termin do każdego miasta' : `Pokaż wszystkie terminy (${res.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
