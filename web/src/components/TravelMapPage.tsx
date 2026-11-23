/**
 * Mapa podróżnika (?mapa): kliknięciem zaznaczasz kraje, w których byłeś (zapis w przeglądarce), widzisz statystyki
 * i najtańsze loty do krajów, w których jeszcze nie byłeś. Link z listą krajów (?mapa&kraje=es,it) i obrazek PNG
 * do udostępnienia — rysowany na płótnie z tych samych konturów.
 */
import { useEffect, useMemo, useState } from 'react';
import { geoConicConformal, geoGraticule10, geoPath } from 'd3-geo';
import type { FeatureCollection, MultiPolygon } from 'geojson';
import { Download, Link2, Map as MapIcon } from 'lucide-react';
import { fetchDeals, fetchMeta, type Deal, type Meta } from '../lib/api';
import { DEFAULT_FILTERS } from '../lib/query';
import { EUROPE, ISO_NAME, ISO_NUM, useVisited } from '../lib/visited';
import { dayShort, flagEmoji, money, nightsLabel } from '../lib/format';
import { Panel, ToolPage, chip, countryName } from './ToolUi';

type Basemap = FeatureCollection<MultiPolygon, { name: string }>;
const W = 960;
const H = 720;
// zasięg mapy: od Islandii i Kanarów po Kaukaz i Zatokę Perską
const EXTENT: [number, number][] = [
  [-24, 64],
  [-18, 27],
  [50, 38],
  [42, 68],
  [30, 71],
  [34, 25],
];

function projectionFor(w: number, h: number, pad: number) {
  return geoConicConformal()
    .parallels([35, 65])
    .rotate([-14, 0])
    .fitExtent(
      [
        [pad, pad],
        [w - pad, h - pad],
      ],
      { type: 'MultiPoint', coordinates: EXTENT },
    );
}

const codeOf = (f: Basemap['features'][number]) => ISO_NUM[String(f.id)] ?? ISO_NAME[f.properties.name] ?? null;

export default function TravelMapPage() {
  const shared = (new URLSearchParams(location.search).get('kraje') ?? '')
    .toLowerCase()
    .split(',')
    .filter((x) => /^[a-z]{2}$/.test(x));
  const [visited, toggle, setAll] = useVisited();
  const [viewShared, setViewShared] = useState(shared.length > 0);
  const shown = viewShared ? shared : visited;
  const [basemap, setBasemap] = useState<Basemap | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    import('../assets/basemap.json').then((m) => setBasemap(m.default as unknown as Basemap));
    fetchMeta().then(setMeta, () => {});
    fetchDeals({ ...DEFAULT_FILTERS, minDiscount: -100, sort: 'price', perRoute: 1, limit: 400 }, undefined).then(
      (r) => setDeals(r.deals),
      () => setDeals([]),
    );
  }, []);

  const geo = useMemo(() => {
    if (!basemap) return null;
    const path = geoPath(projectionFor(W, H, 10));
    return {
      graticule: path(geoGraticule10()) ?? '',
      countries: basemap.features.map((f) => ({ cc: codeOf(f), name: f.properties.name, d: path(f) ?? '' })),
    };
  }, [basemap]);

  const flyable = useMemo(() => new Set((meta?.countries ?? []).map((c) => c.code)), [meta]);
  const set = new Set(shown);
  const abroad = shown.filter((c) => c !== 'pl');
  const europe = abroad.filter((c) => EUROPE.has(c)).length;
  const flyVisited = [...flyable].filter((c) => set.has(c)).length;

  // najtańszy wyjazd do każdego kraju, w którym jeszcze nie byłeś
  const fresh = useMemo(() => {
    if (!deals) return null;
    const best = new Map<string, Deal>();
    for (const d of deals) {
      const cc = d.destination.countryCode;
      if (set.has(cc) || cc === 'pl') continue;
      const cur = best.get(cc);
      if (!cur || d.price < cur.price) best.set(cc, d);
    }
    return [...best.values()].sort((a, b) => a.price - b.price).slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, shown.join(',')]);

  const chips = useMemo(() => {
    const all = new Set<string>([...flyable, ...EUROPE, ...shown]);
    all.delete('pl');
    return [...all].map((cc) => ({ cc, name: countryName(cc) })).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [flyable, shown]);

  const shareLink = `${location.origin}${location.pathname}?mapa&kraje=${abroad.join(',')}`;
  const copyLink = async () => {
    await navigator.clipboard.writeText(shareLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = async () => {
    if (!basemap) return;
    const blob = await mapImage(basemap, set, abroad.length, europe);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'moja-mapa-podroznika.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const onCountry = (cc: string | null) => {
    if (!cc || cc === 'pl' || viewShared) return;
    toggle(cc);
  };

  return (
    <ToolPage
      title="Mapa podróżnika"
      docTitle="Mapa podróżnika — zaznacz kraje, w których byłeś"
      Icon={MapIcon}
      wide
      lead="Kliknij kraje, w których już byłeś. Zapiszemy je w tej przeglądarce i podpowiemy najtańsze loty tam, gdzie jeszcze Cię nie było."
    >
      {viewShared && (
        <Panel className="mt-4 border-cyan-dim">
          <p className="text-[15px] text-ink-2">
            Oglądasz czyjąś mapę: {abroad.length} {abroad.length === 1 ? 'kraj' : abroad.length < 5 ? 'kraje' : 'krajów'}.{' '}
            <button type="button" onClick={() => setViewShared(false)} className="font-semibold text-cyan hover:underline">
              Pokaż moją mapę
            </button>
            {' · '}
            <button type="button" onClick={() => (setAll([...new Set([...visited, ...shared])]), setViewShared(false))} className="font-semibold text-cyan hover:underline">
              Dodaj te kraje do mojej
            </button>
          </p>
        </Panel>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="relative overflow-hidden rounded-xl border border-line" style={{ background: 'radial-gradient(ellipse at 55% 40%, var(--sea-glow), var(--sea))' }}>
          {!geo && <div className="aspect-[4/3] animate-pulse" />}
          {geo && (
            <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group" aria-label="Mapa krajów — kliknij, żeby zaznaczyć odwiedzony">
              <path d={geo.graticule} fill="none" stroke="var(--line)" strokeWidth={0.6} opacity={0.6} />
              {geo.countries.map((c, i) => {
                const on = c.cc != null && set.has(c.cc);
                const home = c.cc === 'pl';
                return (
                  <path
                    key={i}
                    d={c.d}
                    fill={home ? 'var(--land-home)' : on ? 'rgba(99,219,149,0.55)' : c.cc && flyable.has(c.cc) ? 'var(--land)' : '#18252f'}
                    stroke={c.cc && c.cc === hover ? 'var(--cyan)' : on ? 'var(--green)' : 'var(--land-line)'}
                    strokeWidth={c.cc && c.cc === hover ? 1.6 : 0.6}
                    className={c.cc && !home && !viewShared ? 'cursor-pointer' : ''}
                    onClick={() => onCountry(c.cc)}
                    onMouseEnter={() => setHover(c.cc)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <title>{c.cc ? countryName(c.cc) : c.name}</title>
                  </path>
                );
              })}
            </svg>
          )}
          {hover && (
            <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-bg/85 px-2 py-1 text-[14px] font-semibold text-ink">
              {flagEmoji(hover)} {countryName(hover)}
              {set.has(hover) ? ' · byłem' : flyable.has(hover) ? ' · latamy tam' : ''}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <Panel>
            <p className="text-[48px] font-extrabold leading-none tabular-nums text-green">{abroad.length}</p>
            <p className="text-[15px] text-ink-2">{abroad.length === 1 ? 'kraj' : abroad.length > 1 && abroad.length < 5 ? 'kraje' : 'krajów'} poza Polską</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[14px]">
              <div>
                <dt className="text-muted">Europa</dt>
                <dd className="font-mono text-[18px] font-bold text-ink">
                  {europe}/{EUROPE.size - 1}
                </dd>
              </div>
              <div>
                <dt className="text-muted">nasze kierunki</dt>
                <dd className="font-mono text-[18px] font-bold text-ink">
                  {flyVisited}/{flyable.size}
                </dd>
              </div>
            </dl>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-2">
              <div className="h-full bg-green" style={{ width: `${(europe / (EUROPE.size - 1)) * 100}%` }} />
            </div>
          </Panel>
          {!viewShared && abroad.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copyLink} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[14px] font-semibold text-ink-2 hover:text-ink">
                <Link2 size={15} aria-hidden="true" /> {copied ? 'Skopiowano link' : 'Link do mojej mapy'}
              </button>
              <button type="button" onClick={download} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[14px] font-semibold text-ink-2 hover:text-ink">
                <Download size={15} aria-hidden="true" /> Obrazek PNG
              </button>
            </div>
          )}
          <p className="text-[13px] text-muted">Jaśniejsze kraje: tam latamy z Katowic i Krakowa (bezpośrednio albo z przesiadką). Polska zaznaczona zawsze.</p>
        </div>
      </div>

      <h2 className="mt-6 text-[20px] font-bold text-ink">Nowy kraj — najtańsze loty tam, gdzie jeszcze nie byłeś</h2>
      {!fresh && <div className="mt-3 h-32 animate-pulse rounded-xl bg-panel" />}
      {fresh && fresh.length === 0 && <p className="mt-2 text-ink-2">Byłeś już wszędzie, dokąd latamy. Szacunek!</p>}
      {fresh && fresh.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {fresh.map((d) => (
            <li key={d.id}>
              <a href={`${import.meta.env.BASE_URL}?okazja=${encodeURIComponent(d.id)}`} className="flex items-baseline justify-between gap-2 rounded-xl border border-line bg-panel p-3 hover:border-cyan-dim">
                <span>
                  <span className="block text-[16px] font-bold text-ink">
                    {flagEmoji(d.destination.countryCode)} {countryName(d.destination.countryCode)}
                  </span>
                  <span className="text-[14px] text-ink-2">
                    {d.destination.city} · {dayShort(d.outbound.date)}
                    {d.nights != null && `, ${nightsLabel(d.nights)}`}
                  </span>
                </span>
                <span className="text-[19px] font-extrabold tabular-nums text-cyan">{money(d.price)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-6 text-[20px] font-bold text-ink">Lista krajów</h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {chips.map(({ cc, name }) => (
          <button key={cc} type="button" disabled={viewShared} aria-pressed={set.has(cc)} onClick={() => toggle(cc)} className={chip(set.has(cc))}>
            <span aria-hidden="true">{flagEmoji(cc)}</span> {name}
          </button>
        ))}
      </div>
    </ToolPage>
  );
}

/** Obrazek 1080×1080 z mapą i liczbą krajów (Path2D z tych samych konturów). */
async function mapImage(basemap: Basemap, set: Set<string>, count: number, europe: number): Promise<Blob> {
  await document.fonts?.ready;
  const S = 1080;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#0a1117';
  ctx.fillRect(0, 0, S, S);
  const path = geoPath(projectionFor(S, S - 220, 30));
  ctx.save();
  ctx.translate(0, 200);
  ctx.strokeStyle = 'rgba(90,210,230,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke(new Path2D(path(geoGraticule10()) ?? ''));
  for (const f of basemap.features) {
    const cc = codeOf(f);
    const p = new Path2D(path(f) ?? '');
    ctx.fillStyle = cc === 'pl' ? '#2a4053' : cc && set.has(cc) ? 'rgba(99,219,149,0.7)' : '#1d2c38';
    ctx.fill(p);
    ctx.strokeStyle = cc && set.has(cc) ? '#63db95' : '#3b5163';
    ctx.lineWidth = 1;
    ctx.stroke(p);
  }
  ctx.restore();
  const SANS = "'Sofia Sans Semi Condensed Variable', system-ui, sans-serif";
  ctx.fillStyle = '#63db95';
  ctx.font = `800 120px ${SANS}`;
  ctx.fillText(String(count), 60, 150);
  const w = ctx.measureText(String(count)).width;
  ctx.fillStyle = '#e4ecf1';
  ctx.font = `700 52px ${SANS}`;
  ctx.fillText(count === 1 ? 'kraj, w którym byłem' : count > 1 && count < 5 ? 'kraje, w których byłem' : 'krajów, w których byłem', 80 + w, 110);
  ctx.fillStyle = '#a9b8c4';
  ctx.font = `500 36px ${SANS}`;
  ctx.fillText(`Europa: ${europe} z ${EUROPE.size - 1}`, 82 + w, 156);
  ctx.fillStyle = '#5ad2e6';
  ctx.font = `700 32px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('lot-hunter.xyz/?mapa', S - 40, S - 36);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
}
