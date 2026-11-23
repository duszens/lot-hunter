import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, Compass, Dices, Landmark, Map as MapIcon, PlaneLanding, RefreshCw, Route, Rss, Sun, Table2, TrendingDown, Waypoints, Wrench, X } from 'lucide-react';
import {
  SORT_KEYS,
  STATIC,
  fetchDeals,
  fetchMeta,
  fetchScan,
  fetchWeekends,
  startScan,
  upcomingPeriods,
  upcomingSchool,
  type Deal,
  type Filters as F,
  type Meta,
  type WeekendGrid,
} from './lib/api';
import { transfers, useTrip } from './lib/trip';
import { TripPanel } from './components/TripPanel';
import { LongWeekends } from './components/LongWeekends';
import { WeekendGridView } from './components/WeekendGridView';
import { ago, monthIn, num } from './lib/format';
import { Filters, Segmented } from './components/Filters';
import { DealRow, dealDomId } from './components/DealRow';
import { RouteMap } from './components/RouteMap';
import { NAV } from './components/SiteHeader';
import { WatchBar } from './components/WatchBar';
import { CompareDock } from './components/Compare';
import { QuickBar } from './components/QuickBar';
import { SinceLastVisit } from './components/SinceLastVisit';
import { fetchWeekendWeather, nextWeekend, type WeekendWeather } from './lib/live';
import { DEFAULT_FILTERS } from './lib/query';

const DEFAULTS: F = DEFAULT_FILTERS;

/** Główne lotniska (przełącznik w nagłówku); pozostałe włącza się w „Więcej”. */
const PRIMARY = ['KTW', 'KRK'];
const TRIP_TYPES = ['return', 'oneway', 'openjaw', 'connect'] as const;

function readUrl(): F {
  const p = new URLSearchParams(location.search);
  const n = (k: string, d: number) => (p.has(k) && Number.isFinite(Number(p.get(k))) ? Number(p.get(k)) : d);
  return {
    origins: p.get('z')?.split(',').filter(Boolean) ?? DEFAULTS.origins,
    tripType: TRIP_TYPES.find((t) => t === p.get('typ')) ?? 'return',
    minNights: n('od', DEFAULTS.minNights),
    maxNights: n('do', DEFAULTS.maxNights),
    month: p.get('m') ?? '',
    period: p.get('okres') ?? '',
    out: p.get('wylot') ?? '',
    back: p.get('powrot') ?? '',
    flex: n('flex', 0),
    soon: p.get('wkrotce') === '1',
    countries: p.get('kraj')?.split(',').filter(Boolean) ?? [],
    dest: p.get('cel') ?? '',
    maxPrice: p.has('max') ? n('max', 0) || null : null,
    weekendOnly: p.get('weekend') === '1',
    mixAirports: p.get('mix') !== '0',
    minDiscount: n('rabat', DEFAULTS.minDiscount),
    maxLeave: p.has('urlop') ? n('urlop', 0) : null,
    minTemp: p.has('temp') ? n('temp', 20) : null,
    minSea: p.has('morze') ? n('morze', 21) : null,
    minDaylight: p.has('dzien') ? n('dzien', 10) : null,
    maxFlight: p.has('lot') ? n('lot', 180) || null : null,
    budget: p.has('budzet') ? n('budzet', 0) || null : null,
    sort: SORT_KEYS.find((s) => s === p.get('sort')) ?? 'score',
  };
}

function writeUrl(f: F, view: View) {
  const p = new URLSearchParams();
  if (view === 'weekends') p.set('widok', 'weekendy');
  if (f.origins.join() !== DEFAULTS.origins.join()) p.set('z', f.origins.join(','));
  if (f.tripType !== 'return') p.set('typ', f.tripType);
  if (f.minNights !== DEFAULTS.minNights) p.set('od', String(f.minNights));
  if (f.maxNights !== DEFAULTS.maxNights) p.set('do', String(f.maxNights));
  if (f.month) p.set('m', f.month);
  if (f.period) p.set('okres', f.period);
  if (f.out) p.set('wylot', f.out);
  if (f.back) p.set('powrot', f.back);
  if (f.flex) p.set('flex', String(f.flex));
  if (f.soon) p.set('wkrotce', '1');
  if (f.countries.length) p.set('kraj', f.countries.join(','));
  if (f.dest) p.set('cel', f.dest);
  if (f.maxLeave != null) p.set('urlop', String(f.maxLeave));
  if (f.minTemp != null) p.set('temp', String(f.minTemp));
  if (f.minSea != null) p.set('morze', String(f.minSea));
  if (f.minDaylight != null) p.set('dzien', String(f.minDaylight));
  if (f.maxFlight) p.set('lot', String(f.maxFlight));
  if (f.budget) p.set('budzet', String(f.budget));
  if (f.maxPrice) p.set('max', String(f.maxPrice));
  if (f.weekendOnly) p.set('weekend', '1');
  if (!f.mixAirports) p.set('mix', '0');
  if (f.minDiscount !== DEFAULTS.minDiscount) p.set('rabat', String(f.minDiscount));
  if (f.sort !== 'score') p.set('sort', f.sort);
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

const plural = (n: number, one: string, few: string, many: string) => {
  if (n === 1) return one;
  const l = n % 10;
  const t = n % 100;
  return l >= 2 && l <= 4 && (t < 12 || t > 14) ? few : many;
};

type View = 'map' | 'weekends';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [filters, setFilters] = useState<F>(readUrl);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [candidates, setCandidates] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hoverCode, setHoverCode] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [animate, setAnimate] = useState(() => !reduceMotion());
  const [view, setView] = useState<View>(() => (new URLSearchParams(location.search).get('widok') === 'weekendy' ? 'weekends' : 'map'));
  const [grid, setGrid] = useState<WeekendGrid | null>(null);
  // link do konkretnej okazji: ?okazja=<id>
  const [pending, setPending] = useState<{ id: string; tried: boolean } | null>(() => {
    const id = new URLSearchParams(location.search).get('okazja');
    return id ? { id, tried: false } : null;
  });
  const { prefs, setPrefs, settings } = useTrip(meta?.origins);
  const [surpriseId, setSurpriseId] = useState<string | null>(null);
  const periods = useMemo(
    () => [...upcomingPeriods(meta?.horizonDays ?? 180), ...upcomingSchool(meta?.horizonDays ?? 180)],
    [meta?.horizonDays],
  );

  const loadMeta = useCallback(
    () =>
      fetchMeta()
        .then((m) => {
          setMeta(m);
          setScanning(m.scan.running);
        })
        .catch((e: Error) => setError(e.message)),
    [],
  );

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    writeUrl(filters, view);
    const ac = new AbortController();
    setLoading(true);
    fetchDeals(filters, settings, ac.signal)
      .then((r) => {
        setDeals(r.deals);
        setCandidates(r.candidates);
        setError(null);
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [filters, reloadKey, settings, view]);

  // otwarcie okazji z linku: jeśli nie ma jej na liście, zawężamy filtry do jej kierunku i miesiąca
  useEffect(() => {
    if (!pending || !loaded || loading) return;
    const hit = deals.find((d) => d.id === pending.id);
    if (hit) {
      setPending(null);
      setOpenId(hit.id);
      requestAnimationFrame(() => document.getElementById(dealDomId(hit.id))?.scrollIntoView({ block: 'start' }));
      return;
    }
    if (pending.tried) {
      setPending(null);
      return;
    }
    const [type, route, out] = pending.id.split(':');
    const dest = route?.split('-')[1]?.split('/')[0];
    setPending({ ...pending, tried: true });
    if (dest && out) {
      setFilters({
        ...DEFAULTS,
        tripType: TRIP_TYPES.find((t) => t === type) ?? 'return',
        dest,
        month: out.slice(0, 7),
        minNights: 1,
        maxNights: 21,
        minDiscount: -100,
      });
    }
  }, [pending, loaded, loading, deals]);

  useEffect(() => {
    if (view !== 'weekends') return;
    setGrid(null);
    fetchWeekends(filters)
      .then(setGrid)
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    // siatka zależy tylko od lotnisk, powrotu na drugie lotnisko i kraju
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, filters.origins.join(), filters.mixAirports, filters.countries.join(), reloadKey]);

  // animacja punktów na mapie tylko przy pierwszym pokazaniu
  useEffect(() => {
    if (!loaded || !animate) return;
    const t = setTimeout(() => setAnimate(false), 2800);
    return () => clearTimeout(t);
  }, [loaded, animate]);

  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(async () => {
      const { scan } = await fetchScan().catch(() => ({ scan: null }));
      if (!scan) return;
      setProgress(scan.total ? scan.done / scan.total : 0);
      if (!scan.running) {
        setScanning(false);
        setProgress(0);
        await loadMeta();
        setReloadKey((k) => k + 1);
      }
    }, 1500);
    return () => clearInterval(t);
  }, [scanning, loadMeta]);

  const refresh = async () => {
    try {
      await startScan();
    } catch {
      // skan już trwa — śledzimy postęp
    }
    setScanning(true);
  };

  const selected = useMemo(() => deals.find((d) => d.id === openId) ?? null, [deals, openId]);
  // lista renderowana partiami (pierwsze 25, kolejne przy przewinięciu) — szybszy start na telefonie
  const [shown, setShown] = useState(25);
  const openIdx = openId ? deals.findIndex((d) => d.id === openId) : -1;
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => setShown(25), [deals]);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShown((n) => n + 40), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, deals]);

  const pickDest = (code: string) => {
    const best = deals.filter((d) => d.destination.code === code).sort((a, b) => b.score - a.score)[0];
    if (!best) return;
    setOpenId(best.id);
    requestAnimationFrame(() =>
      document
        .getElementById(dealDomId(best.id))
        ?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }),
    );
  };

  const primarySel = filters.origins.filter((o) => PRIMARY.includes(o));
  const extraSel = filters.origins.filter((o) => !PRIMARY.includes(o));
  const originMode = primarySel.length === 1 ? primarySel[0] : 'both';
  // mapa i panel wyjazdu: tylko wybrane lotniska wylotu i kierunki z nich
  const selOrigins = useMemo(() => meta?.origins.filter((o) => filters.origins.includes(o.code)) ?? [], [meta, filters.origins]);
  const selDests = useMemo(() => {
    if (!meta) return [];
    if (filters.tripType === 'connect') {
      // kierunki z przesiadką i same lotniska przesiadkowe (żeby narysować trasę przez nie)
      const hubs = new Set((meta.viaDestinations ?? []).flatMap((d) => d.via ?? []));
      return [...(meta.viaDestinations ?? []), ...meta.destinations.filter((d) => hubs.has(d.code))];
    }
    return meta.destinations.filter((d) => !d.from || d.from.some((o) => filters.origins.includes(o)));
  }, [meta, filters.origins, filters.tripType]);
  const transferInfo = useMemo(() => transfers(prefs, meta?.origins ?? []), [prefs, meta]);

  // „Wyczyść filtry”: wszystkie filtry i sortowanie wracają do domyślnych („Twój wyjazd” zostaje)
  const filtersDirty = (Object.keys(DEFAULTS) as (keyof F)[]).some((k) => JSON.stringify(filters[k]) !== JSON.stringify(DEFAULTS[k]));
  const resetFilters = () => {
    setFilters({ ...DEFAULTS, origins: [...DEFAULTS.origins] });
    setOpenId(null);
    setSurpriseId(null);
  };

  /** „Zaskocz mnie”: losowa okazja z listy, częściej te z wyższą oceną. */
  const surprise = () => {
    const pool = deals.filter((d) => d.id !== surpriseId);
    if (!pool.length) return;
    const w = pool.map((d) => (d.score + 5) ** 2);
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    const pick = pool.find((_, i) => (r -= w[i]) < 0) ?? pool[0];
    setSurpriseId(pick.id);
    setOpenId(pick.id);
    requestAnimationFrame(() =>
      document.getElementById(dealDomId(pick.id))?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }),
    );
  };
  const activePeriod = filters.period ? periods.find((w) => w.id === filters.period) : undefined;
  const destName = filters.dest ? (meta?.destinations.find((x) => x.code === filters.dest)?.city ?? filters.dest) : '';
  const [labels, setLabels] = useState<'price' | 'temp' | 'sea' | 'forecast'>('price');
  const [forecast, setForecast] = useState<Record<string, WeekendWeather> | undefined>();
  useEffect(() => {
    if (labels !== 'forecast' || forecast || !meta) return;
    const pts = [...meta.destinations, ...(meta.viaDestinations ?? [])].flatMap((d) => (d.lat != null && d.lon != null ? [{ code: d.code, lat: d.lat, lon: d.lon }] : []));
    fetchWeekendWeather(pts).then(setForecast, () => setForecast({}));
  }, [labels, forecast, meta]);
  const wk = nextWeekend();
  const tempMonthYm = (activePeriod?.start ?? (filters.month ? `${filters.month}-15` : new Date().toISOString())).slice(0, 7);
  const noData = meta && meta.fareCount === 0;
  const destWithDeals = new Set(deals.map((d) => d.destination.code)).size;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="flex h-14 items-center gap-4 px-4 sm:px-5">
          <a href={import.meta.env.BASE_URL} className="flex shrink-0 items-center gap-2.5 text-ink" aria-label="Lot Hunter, strona główna">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
            <span className="hidden text-[19px] font-extrabold tracking-tight sm:inline">Lot Hunter</span>
          </a>

          <Segmented
            label="Lotnisko wylotu"
            value={originMode}
            onChange={(v) => setFilters({ ...filters, origins: [...(v === 'both' ? PRIMARY : [v]), ...extraSel] })}
            options={[
              { value: 'both', label: <><span className="sm:hidden">Oba</span><span className="hidden sm:inline">KTW + KRK</span></> },
              { value: 'KTW', label: <><span className="sm:hidden">KTW</span><span className="hidden sm:inline">Katowice</span></> },
              { value: 'KRK', label: <><span className="sm:hidden">KRK</span><span className="hidden sm:inline">Kraków</span></> },
            ]}
          />

          <nav className="flex items-center gap-0.5 text-[15px]" aria-label="Części serwisu">
            {NAV.filter((n) => n.id !== 'deals').map(({ id, href, label, Icon }) => (
              <a
                key={id}
                href={href}
                title={label}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 font-semibold text-ink-2 hover:text-ink"
              >
                <Icon size={16} aria-hidden="true" />
                <span className="sr-only xl:not-sr-only">{label}</span>
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <p className="hidden text-right text-[13px] leading-tight text-muted md:block" aria-live="polite">
              {scanning ? (
                <span className="text-cyan">Sprawdzam ceny {progress > 0 && `${Math.round(progress * 100)}%`}</span>
              ) : meta?.lastScan ? (
                <>
                  Ceny sprawdzone {ago(meta.lastScan.finishedAt)}
                  <br />
                  {num(meta.lastScan.fares)} lotów
                </>
              ) : null}
            </p>
            {!STATIC && <button
              type="button"
              onClick={refresh}
              disabled={scanning}
              aria-label={scanning ? 'Sprawdzam ceny' : 'Sprawdź ceny teraz'}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-2 px-3 text-[15px] font-semibold text-ink hover:border-cyan disabled:opacity-60"
            >
              <RefreshCw size={15} className={scanning ? 'animate-spin text-cyan' : ''} aria-hidden="true" />
              <span className="hidden sm:inline">{scanning ? 'Sprawdzam' : 'Sprawdź ceny'}</span>
            </button>}
          </div>
        </div>
        {scanning && (
          <div
            className="h-0.5 w-full bg-line"
            role="progressbar"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Postęp sprawdzania cen"
          >
            <div className="h-full bg-cyan transition-[width] duration-700" style={{ width: `${Math.max(progress, 0.03) * 100}%` }} />
          </div>
        )}
      </header>

      <main className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(31rem,37rem)]">
        {/* Mapa */}
        <section
          aria-labelledby="map-title"
          className="flex flex-col px-4 pb-6 pt-5 sm:px-6 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:pb-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            {/* na telefonie nagłówek zawsze w osobnym wierszu: układ nie skacze, gdy dociąga się font */}
            <h1 id="map-title" className="basis-full text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:basis-auto">
              Gdzie polecieć taniej niż zwykle
            </h1>
            <div className="flex items-center gap-3">
              {meta && meta.destinations.length > 0 && view === 'map' && (
                <p className="hidden text-[15px] text-muted 2xl:block">
                  <span className="font-semibold text-cyan">{destWithDeals}</span> z{' '}
                  {filters.tripType === 'connect' ? (meta.viaDestinations?.length ?? 0) : meta.destinations.length}{' '}
                  {filters.tripType === 'connect' ? 'kierunków z przesiadką' : 'kierunków'} ma
                  okazje
                </p>
              )}
              <Segmented
                label="Widok"
                value={view}
                onChange={setView}
                options={[
                  { value: 'map', label: <span className="flex items-center gap-1.5"><MapIcon size={14} aria-hidden="true" />Mapa</span> },
                  { value: 'weekends', label: <span className="flex items-center gap-1.5"><Table2 size={14} aria-hidden="true" />Weekendy</span> },
                ]}
              />
            </div>
          </div>

          <div className="mt-3 h-[min(80vw,30rem)] w-full lg:h-auto lg:min-h-0 lg:flex-1">
            <div className="size-full">
              {view === 'weekends' ? (
                <WeekendGridView
                  grid={grid}
                  onPick={(dest, cell) => {
                    setFilters({
                      ...filters,
                      tripType: 'return',
                      dest,
                      period: '',
                      month: cell.out.slice(0, 7),
                      weekendOnly: true,
                      minNights: 1,
                      maxNights: 4,
                      minDiscount: -100,
                      sort: 'date',
                    });
                    if (window.matchMedia('(max-width: 1023px)').matches) {
                      document.getElementById('list-title')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' });
                    }
                  }}
                />
              ) : meta && loaded ? (
                <RouteMap
                  labels={labels}
                  tempMonth={Number(tempMonthYm.slice(5, 7)) - 1}
                  forecast={forecast}
                  origins={selOrigins.length ? selOrigins : meta.origins.filter((o) => !o.extra)}
                  destinations={selDests}
                  deals={deals}
                  selected={selected}
                  hoverCode={hoverCode}
                  onHover={setHoverCode}
                  onPick={pickDest}
                  animate={animate}
                />
              ) : (
                <div className="size-full animate-pulse rounded-xl bg-panel" />
              )}
            </div>
          </div>

          {view === 'weekends' ? (
            <p className="mt-2 text-[13px] text-muted">
              Najtańszy wyjazd w każdy weekend: wylot czw–sob, powrót nd–pn. Im bardziej zielone tło, tym taniej niż zwykle;
              daty w kolorze bursztynowym to długie weekendy ze świętem. Kliknij cenę, żeby zobaczyć szczegóły.
            </p>
          ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted" aria-label="Legenda mapy">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-cyan" aria-hidden="true" /> okazja, większy punkt to większy rabat
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full border border-muted" aria-hidden="true" /> kierunek bez okazji
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded bg-magenta" aria-hidden="true" /> wybrana trasa
            </li>
            <li className="hidden 2xl:block">kółko myszy lub +/− przybliża, przeciąganie przesuwa</li>
          </ul>
          <div className="flex items-center gap-2 text-[13px] text-muted">
            {labels === 'forecast' && (
              <span>
                {forecast ? 'prognoza' : 'wczytuję prognozę'} na sob–nd {Number(wk.sat.slice(8))}–{Number(wk.sun.slice(8))}.{wk.sun.slice(5, 7)} (☀ słonecznie, ☂ deszcz)
              </span>
            )}
            {(labels === 'temp' || labels === 'sea') && (
              <span>
                {labels === 'temp' ? 'średnia temp. w dzień' : 'woda w morzu'} {monthIn(tempMonthYm).replace(/ \d{4}$/, '')}
              </span>
            )}
            Podpisy:
            <Segmented
              label="Podpisy na mapie"
              value={labels}
              onChange={setLabels}
              options={[
                { value: 'price', label: <span className="text-[13px]">cena</span> },
                { value: 'temp', label: <span className="text-[13px]">pogoda</span> },
                { value: 'sea', label: <span className="text-[13px]">morze</span> },
                { value: 'forecast', label: <span className="text-[13px]">weekend</span> },
              ]}
            />
          </div>
          </div>
          )}
        </section>

        {/* Lista */}
        <section aria-labelledby="list-title" className="border-t border-line bg-panel lg:border-l lg:border-t-0">
          <div className="z-20 border-b border-line bg-panel px-4 py-4 sm:px-5 lg:sticky lg:top-14">
            <Filters
              meta={meta}
              value={filters}
              onChange={setFilters}
              transfers={transferInfo}
              onReset={filtersDirty ? resetFilters : null}
            />
          </div>

          <div className="space-y-3 border-b border-line px-4 py-3 sm:px-5">
            <QuickBar
              meta={meta}
              filters={filters}
              defaults={DEFAULTS}
              onChange={(f) => {
                setFilters(f);
                setOpenId(null);
              }}
              onOpenDeal={(id) => {
                const hit = deals.find((d) => d.id === id);
                if (hit) {
                  setOpenId(id);
                  requestAnimationFrame(() => document.getElementById(dealDomId(id))?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }));
                } else setPending({ id, tried: false });
              }}
            />
            <SinceLastVisit
              deals={deals}
              filters={filters}
              loaded={loaded && !loading}
              onOpen={(d) => {
                setOpenId(d.id);
                requestAnimationFrame(() => document.getElementById(dealDomId(d.id))?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }));
              }}
            />
            {STATIC && (
              <WatchBar
                filters={filters}
                trip={settings}
                onPick={(code) => {
                  setFilters({ ...DEFAULTS, origins: filters.origins, dest: code, minDiscount: -100, minNights: 2, maxNights: 7, sort: 'price' });
                  document.getElementById('list-title')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' });
                }}
              />
            )}
            {filters.tripType !== 'oneway' && (
              <LongWeekends
                periods={periods}
                value={filters.period}
                onChange={(id) => setFilters({ ...filters, period: id, month: '', out: '', back: '', sort: id ? 'price' : filters.sort === 'price' ? 'score' : filters.sort })}
              />
            )}
            {/* panel od razu (bez czekania na dane) — lista pod nim nie przeskakuje */}
            <TripPanel prefs={prefs} onChange={setPrefs} origins={selOrigins.length ? selOrigins : (meta?.origins ?? [])} />
          </div>

          {(filters.dest || activePeriod || (filters.out && !activePeriod)) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-[14px] sm:px-5">
              {activePeriod?.school && (
                <span className="text-ink-2">
                  {activePeriod.name.split(':')[0]}
                  {activePeriod.region ? ` (${activePeriod.region})` : ''}: wyjazdy mieszczące się między {activePeriod.start.slice(8)}.
                  {activePeriod.start.slice(5, 7)} a {activePeriod.end.slice(8)}.{activePeriod.end.slice(5, 7)}, {filters.minNights}–{filters.maxNights} nocy
                  (zmienisz w „Liczba nocy”), najtańszy termin na kierunek.
                </span>
              )}
              {activePeriod && !activePeriod.school && (
                <span className="text-ink-2">
                  {activePeriod.name}: wyloty {activePeriod.start.slice(8)}.{activePeriod.start.slice(5, 7)} lub dzień wcześniej, powrót
                  najpóźniej {activePeriod.end.slice(8)}.{activePeriod.end.slice(5, 7)}, wszystkie ceny (bez progu rabatu).
                </span>
              )}
              {filters.out && !activePeriod && (
                <span className="text-ink-2">
                  Twój termin: wylot {filters.out.slice(8)}.{filters.out.slice(5, 7)}
                  {filters.back && <>, powrót {filters.back.slice(8)}.{filters.back.slice(5, 7)}</>}
                  {filters.flex ? ` (± ${filters.flex} ${filters.flex === 1 ? 'dzień' : 'dni'})` : ''} — wszystkie kierunki i ceny, jeden termin na
                  kierunek.
                </span>
              )}
              {filters.dest && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...filters, dest: '' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-dim px-2.5 py-0.5 font-semibold text-ink hover:border-cyan"
                >
                  Kierunek: {destName}
                  <X size={13} aria-label="usuń" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <h2 id="list-title" className="text-[17px] font-bold text-ink" aria-live="polite">
              {loading && !deals.length
                ? 'Szukam okazji'
                : `${deals.length} ${plural(deals.length, 'okazja', 'okazje', 'okazji')}`}
              {filters.month && <span className="font-normal text-muted"> {monthIn(filters.month)}</span>}
              {filters.budget && <span className="font-normal text-muted"> do {num(filters.budget)} zł na osobę</span>}
              {!loading && candidates > 0 && !filters.budget && (
                <span className="ml-2 hidden text-[13px] font-normal text-muted sm:inline">z {num(candidates)} terminów</span>
              )}
            </h2>
            <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={surprise}
              disabled={!deals.length}
              title="Losuje jedną z okazji na liście — częściej te najlepsze"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[14px] font-semibold text-ink-2 hover:border-cyan hover:text-ink disabled:opacity-50"
            >
              <Dices size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Zaskocz mnie</span>
              <span className="sm:hidden">Losuj</span>
            </button>
            <label className="flex items-center gap-2 text-[13px] text-muted">
              <span className="sr-only">Sortuj</span>
              <select
                value={filters.sort}
                onChange={(e) => setFilters({ ...filters, sort: e.target.value as F['sort'] })}
                className="h-8 rounded-lg border border-line bg-panel-2 px-2 text-[14px] font-semibold text-ink"
              >
                <option value="score">najlepsze okazje</option>
                <option value="price">najniższa cena</option>
                <option value="discount">największy rabat</option>
                <option value="date">najbliższy termin</option>
                <option value="combo">najlepsze z hotelem</option>
                <option value="package">najtaniej z hotelem</option>
                <option value="full">najniższy koszt całkowity</option>
                <option value="value">najtaniej za dzień na miejscu</option>
              </select>
            </label>
            </div>
          </div>

          {error && (
            <div className="m-4 rounded-lg border border-amber/40 bg-amber/10 p-4 text-[15px] text-ink sm:m-5" role="alert">
              <p className="font-semibold">Nie udało się pobrać okazji.</p>
              <p className="mt-1 text-ink-2">
                {error}.{' '}
                {STATIC ? (
                  'Odśwież stronę za chwilę.'
                ) : (
                  <>
                    Sprawdź, czy serwer działa (<code className="font-mono text-[13px]">npm run dev</code>), i odśwież
                    stronę.
                  </>
                )}
              </p>
            </div>
          )}

          {noData && !scanning && (
            <div className="p-5">
              <p className="text-lg font-semibold text-ink">Baza cen jest pusta.</p>
              {STATIC ? (
                <p className="mt-1 text-ink-2">Ceny pojawią się po najbliższym automatycznym sprawdzeniu.</p>
              ) : (
                <>
                  <p className="mt-1 text-ink-2">Pierwsze sprawdzenie wszystkich tras trwa około 15 sekund.</p>
                  <button type="button" onClick={refresh} className="mt-4 rounded-lg bg-cyan px-4 py-2 font-bold text-bg">
                    Sprawdź ceny teraz
                  </button>
                </>
              )}
            </div>
          )}

          {!loading && !error && !noData && deals.length === 0 && (
            <div className="p-5">
              <p className="text-lg font-semibold text-ink">Brak okazji przy tych filtrach.</p>
              <p className="mt-1 text-ink-2">
                {filters.budget
                  ? `Przy budżecie pokazujemy tylko wyjazdy, dla których znamy cenę noclegu${filters.tripType === 'connect' ? ' — dla części kierunków z przesiadką ceny hoteli dopiero się pojawią' : ''}. Spróbuj wyższego budżetu albo wyłącz budżet i sortuj według kosztu całkowitego.`
                  : 'Spróbuj innego miesiąca, dłuższego pobytu albo niższego progu rabatu w „Więcej”.'}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 rounded-lg border border-cyan px-4 py-2 font-bold text-cyan"
              >
                Wyczyść filtry
              </button>
            </div>
          )}

          {loading && !deals.length && (
            <ul aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="mx-5 my-4 h-16 animate-pulse rounded-lg bg-panel-2" />
              ))}
            </ul>
          )}

          {deals.length > 0 && (
            <ul className={`transition-opacity ${loading ? 'opacity-50' : ''}`}>
              {deals.slice(0, Math.max(shown, openIdx + 1)).map((d) => (
                <DealRow
                  key={d.id}
                  deal={d}
                  open={openId === d.id}
                  highlighted={hoverCode === d.destination.code}
                  surprise={surpriseId === d.id}
                  onToggle={() => setOpenId(openId === d.id ? null : d.id)}
                  onHover={setHoverCode}
                />
              ))}
            </ul>
          )}
          {deals.length > shown && (
            <div ref={moreRef} className="px-4 py-4 text-center sm:px-5">
              <button type="button" onClick={() => setShown(shown + 40)} className="rounded-lg border border-line-2 px-4 py-2 text-[14px] font-semibold text-ink-2 hover:border-cyan hover:text-ink">
                Pokaż kolejne ({deals.length - shown})
              </button>
            </div>
          )}

          <footer className="space-y-3 px-4 py-8 text-[13px] leading-relaxed text-muted sm:px-5">
            <p className="flex flex-col gap-1.5">
              <a href="?planer" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Route size={15} aria-hidden="true" />
                Planer podróży: terminy, plan dnia po dniu, koszty i lista rzeczy
              </a>
              <a href="?zobacz" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Landmark size={15} aria-hidden="true" />
                Co warto zobaczyć: przewodniki po kierunkach
              </a>
              <a href="?lotniska" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <PlaneLanding size={15} aria-hidden="true" />
                Z lotniska do miasta: dojazdy, czas i ceny biletów
              </a>
              <a href="?wycieczki" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Waypoints size={15} aria-hidden="true" />
                Wycieczki: kilka miast w jednej podróży i wspólny kierunek ze znajomymi
              </a>
            </p>
            <p>
              <a href="raport.html" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <TrendingDown size={15} aria-hidden="true" />
                Raport cen: co potaniało w tym tygodniu, najtaniej w najbliższym miesiącu, ferie
              </a>
            </p>
            <p>
              <a href="?urlop" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <CalendarRange size={15} aria-hidden="true" />
                Planer urlopu: jak ułożyć dni urlopu przy świętach, żeby mieć najwięcej wolnego
              </a>
            </p>
            <p>
              <a href="?narzedzia" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Wrench size={15} aria-hidden="true" />
                Narzędzia: odszkodowanie za lot, bagaż podręczny, co spakować, pociąg czy samolot, mapa podróżnika, rekordy cen
              </a>
            </p>
            <p>
              <a href="?dokad" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Compass size={15} aria-hidden="true" />
                Dokąd polecieć? Kilka pytań i kierunki dopasowane do Ciebie
              </a>
            </p>
            <p>
              <a href="?wycieczki=dzien" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-cyan hover:underline">
                <Sun size={15} aria-hidden="true" />
                Jednodniowe wypady: rano tam, wieczorem z powrotem
              </a>
            </p>
            <p className="text-[14px] text-ink-2">
              <a href="tanie-loty.html" className="font-semibold text-cyan hover:underline">Tanie loty według miesięcy i zestawienia</a> ·{' '}
              <a href="odloty/ktw.html" className="text-cyan hover:underline">odloty z Katowic</a> ·{' '}
              <a href="odloty/krk.html" className="text-cyan hover:underline">odloty z Krakowa</a> ·{' '}
              <a href="widzet.html" className="text-cyan hover:underline">widżet na Twoją stronę</a>
            </p>
            {meta?.feeds && meta.feeds.length > 0 && (
              <p>
                <span className="inline-flex items-center gap-1 font-semibold text-ink-2">
                  <Rss size={13} className="text-amber" aria-hidden="true" /> Okazje w czytniku RSS.
                </span>{' '}
                Dodaj kanał do Feedly, Inoreadera albo aplikacji na telefonie — nowe okazje i spadki cen pojawią się same (przez IFTTT
                także na Telegramie czy w e-mailu):{' '}
                {meta.feeds.map((f, i) => (
                  <span key={f.file}>
                    {i > 0 && ', '}
                    <a href={f.file} className="text-cyan hover:underline">
                      {f.title.replace(/^Lot Hunter — /, '')}
                    </a>
                  </span>
                ))}
                .
              </p>
            )}
            <p>
              <span className="font-semibold text-ink-2">Jak liczymy okazje.</span> Dla każdej trasy wyznaczamy typową cenę
              z kalendarza na najbliższe miesiące i historii zmian. Pokazujemy terminy tańsze od niej co najmniej o
              ustawiony próg.
            </p>
            <p>
              <span className="font-semibold text-ink-2">Źródła.</span>{' '}
              {(meta?.providers ?? []).map((p, i) => (
                <span key={p.id}>
                  {i > 0 && '; '}
                  {p.label}
                  {!p.enabled
                    ? ' (wyłączone, brak tokenu)'
                    : p.status && !p.status.ok
                      ? ` (błąd: ${p.status.error})`
                      : p.status
                        ? ` (${p.status.routes} kierunków)`
                        : ''}
                </span>
              ))}
              . Ceny lotów za osobę, bez bagażu rejestrowanego. Hotele: Xotelo (TripAdvisor). Pogoda i woda w morzu:
              Open-Meteo (średnie z ostatnich lat). Poziom cen: Eurostat i Bank Światowy. Kursy walut: NBP.
            </p>
            <p>
              <span className="font-semibold text-ink-2">Czas na miejscu.</span> Liczymy od wyjścia z lotniska (godzinę po
              przylocie) do wyjazdu na lotnisko (dwie godziny przed odlotem); „dzień” to 14 godzin między 8:00 a 22:00.
            </p>
          </footer>
        </section>
      </main>
      <CompareDock />
    </div>
  );
}
