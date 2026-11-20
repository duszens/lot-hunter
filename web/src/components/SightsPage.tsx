/**
 * Podstrona „Co warto zobaczyć”: krótkie przewodniki po kierunkach (?zobacz — lista, ?zobacz=BCN — miasto).
 * Opisy pisane ręcznie, zdjęcia i położenie z Wikipedii / Wikimedia Commons (autor i licencja przy zdjęciu).
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Clock, ExternalLink, Lightbulb, MapPin, PlaneLanding, Route, Search, TicketsPlane } from 'lucide-react';
import { fetchMeta, type GeoAirport, type Meta } from '../lib/api';
import { flagEmoji } from '../lib/format';
import { GUIDE_TITLES, hoursLabel, imgAt, KIND_LABEL, loadGuides, loadWiki, mapsLink, richGuide, type RichGuide, type RichSight, type WikiInfo } from '../lib/sights';
import { CLIMATE } from '../../../shared/climate';
import { COUNTRY_INFO, mszUrl } from '../../../shared/travel-info';
import { PRICE_LEVEL } from '../../../shared/price-levels';
import { durationLabel, trainFor, trainLink } from '../../../shared/trains';
import { upcomingEvents } from '../../../shared/events';
import { todayPL } from '../../../shared/dates';
import { SiteHeader } from './SiteHeader';

const SightsStreetMap = lazy(() => import('./SightsStreetMap'));
import { WatchButton } from './WatchBar';

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const allDest = (meta: Meta | null): GeoAirport[] => {
  if (!meta) return [];
  const seen = new Map<string, GeoAirport>();
  for (const a of [...meta.destinations, ...(meta.viaDestinations ?? [])]) if (!seen.has(a.code)) seen.set(a.code, a);
  return [...seen.values()];
};

export function Credit({ w, className = '' }: { w: WikiInfo | null; className?: string }) {
  if (!w?.img) return null;
  return (
    <a href={w.file} target="_blank" rel="noopener noreferrer" className={`text-[11px] leading-tight text-muted hover:text-ink-2 ${className}`}>
      fot. {w.author}
      {w.license ? `, ${w.license}` : ''}
    </a>
  );
}

export default function SightsPage() {
  const code = new URLSearchParams(location.search).get('zobacz')?.toUpperCase() ?? '';
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchMeta().then(setMeta, (e: Error) => setError(e.message));
  }, []);
  return (
    <div className="min-h-dvh">
      <SiteHeader current="sights" />
      {error && (
        <p className="m-5 rounded-lg border border-amber/40 bg-amber/10 p-4 text-ink" role="alert">
          Nie udało się wczytać danych: {error}
        </p>
      )}
      {code ? <CityView code={code} meta={meta} /> : <SightsIndex meta={meta} />}
    </div>
  );
}

/* ---------- lista miast ---------- */

function SightsIndex({ meta }: { meta: Meta | null }) {
  const [guides, setGuides] = useState<Awaited<ReturnType<typeof loadGuides>> | null>(null);
  const [wiki, setWiki] = useState<Awaited<ReturnType<typeof loadWiki>> | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    document.title = 'Co warto zobaczyć — przewodniki po kierunkach | Lot Hunter';
    loadGuides().then(setGuides);
    loadWiki().then(setWiki);
  }, []);
  const list = useMemo(() => {
    if (!guides) return [];
    const dests = allDest(meta);
    const byCode = new Map(dests.map((d) => [d.code, d]));
    return Object.values(guides.GUIDES)
      .map((g) => {
        // nazwa z danych strony (po polsku); lotnisko z przewodnikiem albo inne lotnisko tego miasta
        const ap = byCode.get(g.code) ?? dests.find((d) => guides.ALIASES[d.code] === g.code);
        return { g, ap, w: wiki?.wikiInfo(g.code) ?? null };
      })
      .filter((x) => x.ap)
      .filter((x) => !q || norm(`${x.ap!.city} ${x.ap!.country} ${x.g.sights.map((s) => s.name).join(' ')}`).includes(norm(q)))
      .sort((a, b) => a.ap!.country.localeCompare(b.ap!.country, 'pl') || a.ap!.city.localeCompare(b.ap!.city, 'pl'));
  }, [guides, wiki, meta, q]);
  const total = guides ? Object.values(guides.GUIDES).reduce((s, g) => s + g.sights.length, 0) : 0;

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-6 sm:px-6">
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Co warto zobaczyć</h1>
      <p className="mt-1 max-w-3xl text-[15px] text-ink-2">
        Krótkie przewodniki po {guides ? Object.keys(guides.GUIDES).length : '…'} kierunkach, do których latamy z Katowic i Krakowa:
        {total ? ` ${total} miejsc` : ''} z opisem, ile czasu zarezerwować i praktycznymi wskazówkami. Z każdego przewodnika
        jednym kliknięciem zaplanujesz wyjazd.
      </p>
      <label className="mt-4 flex max-w-md items-center gap-2 rounded-lg border border-line-2 bg-panel px-3 focus-within:border-cyan">
        <Search size={16} className="text-muted" aria-hidden="true" />
        <span className="sr-only">Szukaj miasta albo atrakcji</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Miasto, kraj albo atrakcja, np. Alhambra"
          className="h-10 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
      </label>

      {!guides || !meta ? (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <li key={i} className="h-44 animate-pulse rounded-xl bg-panel" />
          ))}
        </ul>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map(({ g, ap, w }) => (
            <li key={g.code}>
              <a
                href={`?zobacz=${ap!.code}`}
                className="group relative block h-44 overflow-hidden rounded-xl border border-line bg-panel hover:border-cyan"
              >
                {w?.img && (
                  <img
                    src={imgAt(w.img, 500)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 size-full object-cover opacity-70 transition-opacity group-hover:opacity-90"
                  />
                )}
                <span className="absolute inset-0 bg-gradient-to-t from-bg via-bg/50 to-transparent" aria-hidden="true" />
                <span className="absolute inset-x-0 bottom-0 p-3">
                  <span className="flex items-baseline gap-2">
                    <span className="text-[20px] font-extrabold leading-tight text-ink">{GUIDE_TITLES[g.code] ?? ap!.city}</span>
                    <span aria-hidden="true">{flagEmoji(ap!.countryCode)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-ink-2">
                    {g.sights
                      .slice(0, 3)
                      .map((s) => s.name)
                      .join(' · ')}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {guides && meta && list.length === 0 && <p className="mt-6 text-ink-2">Nic nie pasuje do „{q}”.</p>}
      <p className="mt-10 max-w-3xl text-[13px] text-muted">
        Opisy: Lot Hunter. Zdjęcia: Wikimedia Commons — autor i licencja przy każdym zdjęciu; położenie i linki: Wikipedia.
        Godziny otwarcia i ceny biletów zmieniają się — sprawdź je przed wyjazdem.
      </p>
    </main>
  );
}

/* ---------- miasto ---------- */

function CityView({ code, meta }: { code: string; meta: Meta | null }) {
  const [g, setG] = useState<RichGuide | null | undefined>(undefined);
  const [street, setStreet] = useState(false);
  useEffect(() => {
    richGuide(code).then(setG);
  }, [code]);
  const ap = useMemo(() => allDest(meta).find((d) => d.code === code), [meta, code]);
  const city = (g && GUIDE_TITLES[g.code]) || ap?.city || code;
  useEffect(() => {
    document.title = `Co warto zobaczyć: ${city} — atrakcje i plan zwiedzania | Lot Hunter`;
  }, [city]);

  if (g === null) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-lg font-semibold text-ink">Nie mamy jeszcze przewodnika dla tego kierunku.</p>
        <a href="?zobacz" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-cyan">
          <ArrowLeft size={16} aria-hidden="true" /> Wszystkie przewodniki
        </a>
      </main>
    );
  }
  if (!g || !meta) return <div className="mx-auto mt-6 h-72 max-w-6xl animate-pulse rounded-xl bg-panel" />;

  const cc = ap?.countryCode ?? '';
  const info = COUNTRY_INFO[cc];
  const train = trainFor(code);
  const events = upcomingEvents(code, todayPL());
  const level = PRICE_LEVEL[cc]?.[0];
  const fx = meta.fx?.[cc];
  const climate = CLIMATE[code] ?? CLIMATE[g.code];
  const viaOnly = ap?.via && !ap.from;
  const totalHours = g.sights.filter((s) => s.kind !== 'wycieczka').reduce((s, x) => s + x.hours, 0);

  return (
    <main className="pb-14">
      <section className="relative overflow-hidden border-b border-line">
        {g.w?.img && (
          <img src={imgAt(g.w.img, 960)} alt="" className="absolute inset-0 size-full object-cover opacity-45" fetchPriority="high" />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-bg via-bg/75 to-bg/30" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-10 sm:px-6 sm:pt-16">
          <a href="?zobacz" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-cyan">
            <ArrowLeft size={15} aria-hidden="true" /> Wszystkie przewodniki
          </a>
          <h1 className="mt-2 text-[32px] font-extrabold leading-tight tracking-tight text-ink sm:text-[40px]">
            Co warto zobaczyć: {city} <span aria-hidden="true">{flagEmoji(cc)}</span>
          </h1>
          <p className="mt-2 max-w-3xl text-[17px] text-ink">{g.intro}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={`?planer&cel=${code}`} className="inline-flex items-center gap-2 rounded-lg bg-cyan px-4 py-2 text-[15px] font-bold text-bg hover:brightness-110">
              <Route size={16} aria-hidden="true" /> Zaplanuj wyjazd
            </a>
            <a
              href={`${import.meta.env.BASE_URL}?cel=${code}${viaOnly ? '&typ=connect' : ''}&rabat=-100`}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan px-4 py-2 text-[15px] font-bold text-cyan hover:bg-cyan/10"
            >
              <TicketsPlane size={16} aria-hidden="true" /> Okazje lotnicze
            </a>
            {ap && <WatchButton d={ap} className="!px-4 !text-[15px]" />}
            <a href={`?lotnisko=${code}`} className="inline-flex items-center gap-2 rounded-lg border border-line-2 px-4 py-2 text-[15px] font-semibold text-ink-2 hover:text-ink">
              <PlaneLanding size={16} aria-hidden="true" /> Z lotniska do miasta
            </a>
          </div>
          <Credit w={g.w} className="mt-3 block" />
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="sights-title">
          <h2 id="sights-title" className="text-[20px] font-bold text-ink">
            {g.sights.length} miejsc wartych zobaczenia
          </h2>
          <p className="mt-0.5 text-[14px] text-muted">
            Kolejność = nasze priorytety. Same zabytki i muzea w mieście to ok. {Math.round(totalHours)} h zwiedzania, plus wycieczki
            za miasto.
          </p>
          <ol className="mt-4 space-y-4">
            {g.sights.map((s, i) => (
              <SightCard key={s.id} s={s} n={i + 1} />
            ))}
          </ol>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start" aria-label="Informacje praktyczne">
          {street ? (
            <div className="h-80 overflow-hidden rounded-xl border border-line">
              <Suspense fallback={<div className="size-full animate-pulse bg-panel" />}>
                <SightsStreetMap
                  points={g.sights.flatMap((s, i) => (s.w?.lat != null && s.w.lon != null ? [{ id: s.id, label: String(i + 1), name: s.name, lat: s.w.lat, lon: s.w.lon, color: s.kind === 'wycieczka' ? 'var(--muted)' : 'var(--cyan)' }] : []))}
                  routes={[]}
                  onPick={(id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                />
              </Suspense>
            </div>
          ) : (
            <>
              <SightsMap guide={g} airport={ap} />
              <button type="button" onClick={() => setStreet(true)} className="w-full rounded-lg border border-line-2 py-2 text-[14px] font-semibold text-cyan hover:border-cyan">
                Pokaż na mapie ulic
              </button>
            </>
          )}
          <div className="rounded-xl border border-line bg-panel p-4 text-[14px] text-ink-2">
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Przed wyjazdem</h2>
            <ul className="space-y-1.5">
              {info && (
                <li>
                  <span className="font-semibold text-ink">{info.doc === 'id' ? 'Dowód osobisty wystarczy' : 'Potrzebny paszport'}</span>
                  {info.docNote ? ` + ${info.docNote}` : ''}.{' '}
                  <a href={mszUrl(cc)} target="_blank" rel="noopener noreferrer" className="text-cyan hover:underline">
                    MSZ
                  </a>
                </li>
              )}
              {fx && (
                <li>
                  Waluta: <span className="font-semibold text-ink">{fx.currency}</span> ({fx.unit} {fx.currency} ={' '}
                  {fx.rate.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł)
                </li>
              )}
              {level != null && (
                <li>
                  Ceny na miejscu ok.{' '}
                  <span className={`font-semibold ${level < 1 ? 'text-green' : 'text-ink'}`}>
                    {Math.abs(level - 1) < 0.05 ? 'jak w Polsce' : level < 1 ? `${Math.round((1 - level) * 100)}% niższe` : `${Math.round((level - 1) * 100)}% wyższe`}
                  </span>
                  {Math.abs(level - 1) >= 0.05 && ' niż w Polsce'}
                </li>
              )}
              {info?.adapter && <li>Gniazdka typu {info.plugs} — weź przejściówkę</li>}
              {train && (
                <li>
                  Pociągiem:{' '}
                  {(['krk', 'ktw'] as const)
                    .filter((k) => train[k])
                    .map((k, i) => (
                      <span key={k}>
                        {i > 0 && ', '}z {k === 'krk' ? 'Krakowa' : 'Katowic'} ok. {durationLabel(train[k]![0])} (od ok. {train[k]![1]} zł)
                      </span>
                    ))}{' '}
                  <a href={trainLink(train.krk ? 'krk' : 'ktw', train.station)} target="_blank" rel="noopener noreferrer" className="text-cyan hover:underline">
                    trasa
                  </a>
                </li>
              )}
              {info?.left && <li>Ruch lewostronny</li>}
            </ul>
          </div>
          {events.length > 0 && (
            <div className="rounded-xl border border-line bg-panel p-4 text-[14px] text-ink-2">
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Wydarzenia w ciągu roku</h2>
              <ul className="space-y-1.5">
                {events.map((e) => (
                  <li key={e.name}>
                    <span className="font-semibold text-ink">{e.name}</span>{' '}
                    <span className="text-muted">
                      zwykle {e.start.slice(8)}.{e.start.slice(5, 7)}
                      {e.end !== e.start && <>–{e.end.slice(8)}.{e.end.slice(5, 7)}</>}
                    </span>
                    <span className="block text-[13px]">{e.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {climate && (
            <div className="rounded-xl border border-line bg-panel p-4">
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Pogoda w ciągu roku</h2>
              <ol className="grid grid-cols-12 items-end gap-0.5" aria-label="Średnia temperatura w dzień w kolejnych miesiącach">
                {climate.map(([t, rain], m) => (
                  <li key={m} className="flex flex-col items-center gap-1" title={`${MONTHS[m]}: ${Math.round(t)}°C, ${rain} dni z deszczem`}>
                    <span className="font-mono text-[10px] tabular-nums text-ink-2">{Math.round(t)}</span>
                    <span
                      className="w-full rounded-sm"
                      style={{
                        height: `${Math.max(4, Math.min(56, (t + 5) * 1.4))}px`,
                        background: t >= 25 ? 'var(--amber)' : t >= 15 ? 'var(--green)' : 'var(--cyan-dim)',
                      }}
                    />
                    <span className="text-[10px] text-muted">{MONTHS[m].slice(0, 1)}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-[12px] text-muted">Średnia temperatura maksymalna (°C), Open-Meteo 2020–2024.</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

function SightCard({ s, n }: { s: RichSight; n: number }) {
  const img = imgAt(s.w?.img, 500);
  return (
    <li id={s.id} className="scroll-mt-20 overflow-hidden rounded-xl border border-line bg-panel sm:grid sm:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="relative aspect-[16/9] bg-panel-2 sm:aspect-auto sm:h-full">
        {img ? (
          <img src={img} alt={s.name} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center font-mono text-[40px] font-bold text-line-2" aria-hidden="true">
            {n}
          </span>
        )}
        <span className="absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-bg/85 font-mono text-[13px] font-bold text-cyan">
          {n}
        </span>
      </div>
      <div className="p-4">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
          <span>{KIND_LABEL[s.kind]}</span>
          <span className="inline-flex items-center gap-1 normal-case tracking-normal">
            <Clock size={12} aria-hidden="true" /> {hoursLabel(s.hours)}
          </span>
        </p>
        <h3 className="mt-1 text-[19px] font-bold leading-tight text-ink">{s.name}</h3>
        <p className="mt-1.5 text-[15px] text-ink-2">{s.text}</p>
        {s.tip && (
          <p className="mt-2 flex items-start gap-1.5 text-[14px] text-ink-2">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-amber" aria-hidden="true" />
            {s.tip}
          </p>
        )}
        <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          {s.w?.lat != null && s.w.lon != null && (
            <a href={mapsLink(s.w.lat, s.w.lon)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-cyan hover:underline">
              <MapPin size={13} aria-hidden="true" /> Mapa
            </a>
          )}
          {s.w?.url && (
            <a href={s.w.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-cyan hover:underline">
              <ExternalLink size={13} aria-hidden="true" /> Wikipedia
            </a>
          )}
          <Credit w={s.w} />
        </p>
      </div>
    </li>
  );
}

/** Szkic położenia miejsc względem lotniska (bez mapy ulic). */
export function SightsMap({ guide, airport, highlight }: { guide: RichGuide; airport?: { lat: number | null; lon: number | null; code: string }; highlight?: Set<string> }) {
  const pts = guide.sights.map((s, i) => ({ s, i, lat: s.w?.lat, lon: s.w?.lon })).filter((p) => p.lat != null && p.lon != null) as {
    s: RichSight;
    i: number;
    lat: number;
    lon: number;
  }[];
  if (pts.length < 2) return null;
  const all = [...pts.map((p) => ({ lat: p.lat, lon: p.lon })), ...(airport?.lat != null && airport.lon != null ? [{ lat: airport.lat, lon: airport.lon }] : [])];
  const lat0 = all.reduce((s, p) => s + p.lat, 0) / all.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const W = 300;
  const H = 220;
  const pad = 18;
  const xs = all.map((p) => p.lon * kx);
  const ys = all.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-3), (H - 2 * pad) / Math.max(y1 - y0, 1e-3));
  const ox = (W - (x1 - x0) * sc) / 2;
  const oy = (H - (y1 - y0) * sc) / 2;
  const P = (p: { lat: number; lon: number }) => ({ x: ox + (p.lon * kx - x0) * sc, y: H - (oy + (p.lat - y0) * sc) });
  const kmAcross = ((Math.max(x1 - x0, (y1 - y0)) * 111) | 0) || 1;
  return (
    <figure className="rounded-xl border border-line bg-[#0b1218] p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Położenie miejsc względem siebie i lotniska">
        <defs>
          <pattern id="sm-grid" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M30 0H0V30" fill="none" stroke="var(--line)" strokeWidth="1" opacity="0.6" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#sm-grid)" />
        {airport?.lat != null && airport.lon != null && (
          <g>
            <circle cx={P({ lat: airport.lat, lon: airport.lon }).x} cy={P({ lat: airport.lat, lon: airport.lon }).y} r="5" fill="var(--cyan)" />
            <text
              x={P({ lat: airport.lat, lon: airport.lon }).x}
              y={P({ lat: airport.lat, lon: airport.lon }).y - 8}
              textAnchor="middle"
              className="fill-cyan font-mono text-[10px] font-semibold"
            >
              ✈ {airport.code}
            </text>
          </g>
        )}
        {pts.map(({ s, i, lat, lon }) => {
          const p = P({ lat, lon });
          const on = highlight?.has(s.id);
          return (
            <a key={s.id} href={`#${s.id}`} aria-label={`${i + 1}. ${s.name}`}>
              <circle cx={p.x} cy={p.y} r="8" fill="var(--panel)" stroke={on ? 'var(--magenta)' : s.kind === 'wycieczka' ? 'var(--muted)' : 'var(--ink-2)'} strokeWidth="2" />
              <text x={p.x} y={p.y + 3.5} textAnchor="middle" className="fill-ink font-mono text-[9px] font-bold">
                {i + 1}
              </text>
            </a>
          );
        })}
      </svg>
      <figcaption className="px-1 pt-1 text-[11px] text-muted">Szkic położenia (ok. {kmAcross} km w poprzek), numery jak na liście.</figcaption>
    </figure>
  );
}
