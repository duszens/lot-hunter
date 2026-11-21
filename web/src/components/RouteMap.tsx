import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { geoConicConformal, geoGraticule10, geoPath } from 'd3-geo';
import type { FeatureCollection, MultiPolygon } from 'geojson';
import { Minus, Plus, Scan } from 'lucide-react';
import type { Deal, GeoAirport } from '../lib/api';
import { flagEmoji, money, pct } from '../lib/format';
import { CLIMATE } from '../../../shared/climate';
import { SEA } from '../../../shared/sea';

/**
 * Mapa kierunków w stylu nocnej mapy nawigacyjnej.
 * Kontury krajów: Natural Earth 1:50m (web/scripts/build-basemap.mjs), rzut stożkowy konforemny
 * dopasowany do lotnisk. Trasy rysowane po kole wielkim, jak lecą samoloty.
 * Punkty i etykiety mają stały rozmiar niezależnie od przybliżenia.
 */

type Basemap = FeatureCollection<MultiPolygon, { name: string }>;
// kontury krajów (ok. 330 KB) w osobnym pliku — nie spowalniają startu strony; punkty i trasy rysują się od razu
let basemapCache: Basemap | null = null;
const loadBasemap = () =>
  import('../assets/basemap.json').then((m) => (basemapCache = m.default as unknown as Basemap));
const POLAND = '616';
const MAX_ZOOM = 8;

type LonLat = [number, number];
interface Point {
  a: GeoAirport;
  base: [number, number]; // współrzędne mapy przy przybliżeniu 1
  dist: number; // km od najbliższego lotniska wylotu
  near: string; // kod najbliższego lotniska wylotu (KTW/KRK)
  deal: Deal | null;
}
interface View {
  k: number;
  x: number;
  y: number;
}

const RAD = Math.PI / 180;
function km(a: LonLat, b: LonLat) {
  const h =
    Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const ll = (a: GeoAirport): LonLat => [a.lon!, a.lat!];
/** Przesunięcie podpisu lotniska wylotu względem punktu: [dx, dy, wyrównanie]. */
const HOME_LABEL: Record<string, [number, number, 'start' | 'end']> = {
  KTW: [-2, -8, 'end'],
  KRK: [7, 14, 'start'],
  WRO: [-7, 4, 'end'],
  OSR: [-7, 14, 'end'],
  RZE: [7, 4, 'start'],
};
const hasGeo = (a: GeoAirport) => a.lat != null && a.lon != null;

export function RouteMap({
  origins,
  destinations,
  deals,
  selected,
  hoverCode,
  onHover,
  onPick,
  animate,
  labels: labelMode = 'price',
  tempMonth = new Date().getMonth(),
  forecast,
}: {
  /** Podpisy punktów: cena okazji, średnia temperatura w dzień albo temperatura morza w miesiącu wyjazdu. */
  labels?: 'price' | 'temp' | 'sea' | 'forecast';
  tempMonth?: number;
  /** Prognoza na najbliższy weekend (tryb podpisów 'forecast'). */
  forecast?: Record<string, { tmax: number; rain: number | null; sunny: boolean }>;
  origins: GeoAirport[];
  destinations: GeoAirport[];
  deals: Deal[];
  selected: Deal | null;
  hoverCode: string | null;
  onHover: (code: string | null) => void;
  onPick: (code: string) => void;
  animate: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [basemap, setBasemap] = useState<Basemap | null>(basemapCache);
  useEffect(() => {
    if (!basemap) loadBasemap().then(setBasemap, () => {});
  }, [basemap]);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [focus, setFocus] = useState<string | null>(null);
  const drag = useRef<{ id: number; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);
  const dragged = useRef(false); // ostatni gest był przeciąganiem → nie traktuj go jak kliknięcia

  // rozmiar kontenera → mapa wypełnia dostępne miejsce
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (!size) return null;
    const o = origins.filter(hasGeo);
    const d = destinations.filter(hasGeo);
    if (!o.length) return null;
    const pad = Math.min(48, size.w * 0.06);
    const projection = geoConicConformal()
      .parallels([35, 65])
      .rotate([-14, 0])
      .fitExtent(
        [
          [pad, pad],
          [size.w - pad, size.h - pad],
        ],
        { type: 'MultiPoint', coordinates: [...o, ...d].map(ll) },
      );
    const path = geoPath(projection);
    const countries = (basemap?.features ?? []).map((f) => ({ id: String(f.id), name: f.properties.name, d: path(f) ?? '' }));
    const graticule = path(geoGraticule10()) ?? '';

    const best = new Map<string, Deal>();
    for (const x of deals) {
      const cur = best.get(x.destination.code);
      if (!cur || x.score > cur.score) best.set(x.destination.code, x);
    }
    const points: Point[] = d.map((a) => {
      const near = o.map((h) => ({ h, km: km(ll(h), ll(a)) })).sort((x, y) => x.km - y.km)[0];
      return { a, base: projection(ll(a)) ?? [0, 0], dist: near.km, near: near.h.code, deal: best.get(a.code) ?? null };
    });
    const home = o.map((a) => ({ a, base: projection(ll(a)) ?? ([0, 0] as [number, number]) }));
    const maxDist = Math.max(1, ...points.map((p) => p.dist));
    const route = (from: GeoAirport, to: GeoAirport) =>
      path({ type: 'LineString', coordinates: [ll(from), ll(to)] }) ?? '';
    return { countries, graticule, points, home, maxDist, route };
  }, [size, origins, destinations, deals, basemap]);

  // przy zmianie rozmiaru wracamy do całej mapy
  useEffect(() => setView({ k: 1, x: 0, y: 0 }), [size?.w, size?.h]);

  const clampView = (v: View): View => {
    if (!size) return v;
    const k = Math.min(MAX_ZOOM, Math.max(1, v.k));
    return {
      k,
      x: Math.min(0, Math.max(size.w - size.w * k, v.x)),
      y: Math.min(0, Math.max(size.h - size.h * k, v.y)),
    };
  };

  const zoomAt = (factor: number, cx: number, cy: number) =>
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
      const f = k / v.k;
      return clampView({ k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
    });

  // kółko myszy: przybliżanie wokół kursora (listener nie-pasywny, żeby nie przewijać strony)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragged.current = false;
    // na ekranie dotykowym bez przybliżenia przesuwanie przewija stronę
    if (e.pointerType !== 'mouse' && view.k === 1) return;
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setView((v) => clampView({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const endDrag = () => {
    dragged.current = Boolean(drag.current?.moved);
    drag.current = null;
  };

  const scr = (b: [number, number]): [number, number] => [b[0] * view.k + view.x, b[1] * view.k + view.y];
  // jeden miesiąc dla wszystkich podpisów, żeby temperatury były porównywalne
  const valueOf = (code: string) =>
    labelMode === 'temp'
      ? (CLIMATE[code]?.[tempMonth]?.[0] ?? null)
      : labelMode === 'sea'
        ? (SEA[code]?.[tempMonth] ?? null)
        : labelMode === 'forecast'
          ? (forecast?.[code]?.tmax ?? null)
          : null;
  /** Symbol pogody przy prognozie: słońce albo deszcz. */
  const iconOf = (code: string) => {
    const f = labelMode === 'forecast' ? forecast?.[code] : undefined;
    return !f ? '' : f.sunny ? ' ☀' : (f.rain ?? 0) >= 50 ? ' ☂' : '';
  };
  const tempOf = (p: Point) => valueOf(p.a.code);
  const tempMode = labelMode !== 'price';

  const active = hoverCode ?? focus;
  const activePoint = active && geo ? geo.points.find((p) => p.a.code === active) ?? null : null;
  const selPoint = selected && geo ? geo.points.find((p) => p.a.code === selected.destination.code) ?? null : null;
  const retFromPoint =
    selected?.returnFrom && geo ? geo.points.find((p) => p.a.code === selected.returnFrom!.code) ?? null : null;

  // etykiety bez nachodzenia: wybrana i wskazana zawsze, potem najlepsze okazje
  const labels = useMemo(() => {
    const out = new Map<string, { x: number; y: number; anchor: 'start' | 'end' }>();
    if (!geo || !size) return out;
    const must = new Set([selected?.destination.code, active].filter(Boolean) as string[]);
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const limit = Math.round(Math.min(22, Math.max(8, (size.w * size.h) / 26000)) * Math.min(view.k, 2.5));
    const order = geo.points
      .filter((p) => p.deal || must.has(p.a.code) || valueOf(p.a.code) != null)
      .sort(
        (a, b) => Number(must.has(b.a.code)) - Number(must.has(a.a.code)) || (b.deal?.score ?? 0) - (a.deal?.score ?? 0),
      );
    for (const p of order) {
      const [x, y] = [p.base[0] * view.k + view.x, p.base[1] * view.k + view.y];
      if (x < -20 || y < -20 || x > size.w + 20 || y > size.h + 20) continue;
      const t = valueOf(p.a.code);
      const text = t != null ? `${p.a.city} ${Math.round(t)}°${iconOf(p.a.code)}` : p.deal && labelMode === 'price' ? `${p.a.city} ${Math.round(p.deal.price)}` : p.a.city;
      const w = text.length * 7.6 + 8;
      const h = 16;
      // w górnym pasie prawy brzeg zajmują przyciski przybliżania
      const right = y < 125 ? size.w - 52 : size.w - 12;
      const anchor = x + 9 + w > right ? 'end' : 'start';
      const lx = anchor === 'start' ? x + 9 : x - 9;
      const box = { x1: anchor === 'start' ? lx : lx - w, x2: anchor === 'start' ? lx + w : lx, y1: y - h / 2, y2: y + h / 2 };
      const hit = placed.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1);
      if (!must.has(p.a.code) && (hit || out.size >= limit)) continue;
      placed.push(box);
      out.set(p.a.code, { x: lx, y: y + 4.5, anchor });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, size, view, selected, active, labelMode, tempMonth, forecast]);

  const dealCount = geo ? geo.points.filter((p) => p.deal).length : 0;
  const delay = (p: Point) => `${(p.dist / (geo?.maxDist ?? 1)) * 1.6}s`;
  const originOf = (d: Deal) => origins.find((o) => o.code === d.origin.code);
  const backOf = (d: Deal) => origins.find((o) => o.code === (d.returnTo?.code ?? d.origin.code));
  /** Lotnisko przesiadkowe (jest wśród kierunków mapy w trybie „Z przesiadką”). */
  const hubOf = (code: string) => destinations.find((a) => a.code === code && hasGeo(a));

  return (
    <div ref={wrap} className="relative size-full overflow-hidden rounded-xl border border-line bg-[var(--sea)]">
      {size && geo && (
        <svg
          ref={svgRef}
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className={`absolute inset-0 block select-none ${view.k > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
          style={{ touchAction: view.k > 1 ? 'none' : 'pan-y' }}
          role="group"
          aria-label={`Mapa kierunków: ${dealCount} miejsc z okazjami, ${geo.points.length} wszystkich kierunków`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            zoomAt(2, e.clientX - r.left, e.clientY - r.top);
          }}
        >
          <defs>
            <radialGradient id="map-glow" cx="50%" cy="45%" r="70%">
              <stop offset="0" stopColor="var(--sea-glow)" />
              <stop offset="1" stopColor="var(--sea)" />
            </radialGradient>
          </defs>
          <rect width={size.w} height={size.h} fill="url(#map-glow)" />

          {/* podkład: siatka, kraje, trasy — skalowane razem z mapą */}
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <path d={geo.graticule} fill="none" stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.55} />
            {geo.countries.map((c) => (
              <path
                key={c.id + c.name}
                d={c.d}
                fill={c.id === POLAND ? 'var(--land-home)' : 'var(--land)'}
                stroke="var(--land-line)"
                strokeWidth={0.7}
                vectorEffect="non-scaling-stroke"
              >
                <title>{c.name}</title>
              </path>
            ))}

            {activePoint && activePoint !== selPoint && (
              <path
                d={geo.route(activePoint.deal ? (originOf(activePoint.deal) ?? geo.home[0].a) : geo.home[0].a, activePoint.a)}
                fill="none"
                stroke="var(--cyan)"
                strokeWidth={1.5}
                strokeDasharray="4 5"
                vectorEffect="non-scaling-stroke"
                aria-hidden="true"
              />
            )}
            {selected && selPoint && (
              <g aria-hidden="true">
                {/* objazdówka: odcinek lądowy między miastami (kropki) i powrót z drugiego miasta */}
                {retFromPoint && (
                  <path
                    d={geo.route(selPoint.a, retFromPoint.a)}
                    fill="none"
                    stroke="var(--magenta)"
                    strokeWidth={2}
                    strokeDasharray="1 5"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {/* przesiadka: powrót przez lotnisko przesiadkowe (przerywana) */}
                {selected.inbound?.via && hubOf(selected.inbound.via.hub.code) && backOf(selected) && (
                  <path
                    d={`${geo.route(selPoint.a, hubOf(selected.inbound.via.hub.code)!)}${geo.route(hubOf(selected.inbound.via.hub.code)!, backOf(selected)!)}`}
                    fill="none"
                    stroke="var(--magenta)"
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {!selected.inbound?.via && (retFromPoint || (backOf(selected) && backOf(selected)!.code !== selected.origin.code)) && backOf(selected) && (
                  <path
                    d={geo.route((retFromPoint ?? selPoint).a, backOf(selected)!)}
                    fill="none"
                    stroke="var(--magenta)"
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {originOf(selected) && (
                  <path
                    d={
                      selected.outbound.via && hubOf(selected.outbound.via.hub.code)
                        ? `${geo.route(originOf(selected)!, hubOf(selected.outbound.via.hub.code)!)}${geo.route(hubOf(selected.outbound.via.hub.code)!, selPoint.a)}`
                        : geo.route(originOf(selected)!, selPoint.a)
                    }
                    fill="none"
                    stroke="var(--magenta)"
                    strokeWidth={3}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            )}
          </g>

          {/* kierunki bez okazji */}
          {geo.points
            .filter((p) => !p.deal)
            .map((p) => {
              const [x, y] = scr(p.base);
              return (
                <g key={p.a.code} onPointerEnter={() => onHover(p.a.code)} onPointerLeave={() => onHover(null)}>
                  <circle cx={x} cy={y} r={9} fill="transparent" />
                  <circle
                    cx={x}
                    cy={y}
                    r={2.6}
                    fill="var(--bg)"
                    stroke="var(--muted)"
                    strokeWidth={1.2}
                    className={animate ? 'radar-blip' : undefined}
                    style={{ ['--d' as string]: delay(p) }}
                  />
                </g>
              );
            })}

          {/* kierunki z okazjami */}
          {geo.points
            .filter((p) => p.deal)
            .sort((a, b) => a.deal!.score - b.deal!.score)
            .map((p) => {
              const d = p.deal!;
              const [x, y] = scr(p.base);
              const isSel = selected?.destination.code === p.a.code;
              const isActive = active === p.a.code;
              const r = 3.8 + Math.min(Math.max(d.discount, 0), 0.75) * 7;
              return (
                <g
                  key={p.a.code}
                  role="button"
                  tabIndex={0}
                  aria-label={`${p.a.city} (${p.a.code}): od ${money(d.price)}, ${pct(d.discount)} taniej niż zwykle`}
                  className="cursor-pointer outline-none"
                  onPointerEnter={() => onHover(p.a.code)}
                  onPointerLeave={() => onHover(null)}
                  // podpowiedź przy fokusie tylko z klawiatury (po kliknięciu myszą znika razem z kursorem)
                  onFocus={(e) => e.currentTarget.matches(':focus-visible') && setFocus(p.a.code)}
                  onBlur={() => setFocus(null)}
                  onClick={() => !dragged.current && onPick(p.a.code)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPick(p.a.code);
                    }
                  }}
                >
                  <circle cx={x} cy={y} r={Math.max(r + 6, 12)} fill="transparent" />
                  {isSel && <circle cx={x} cy={y} r={r + 5} fill="none" stroke="var(--magenta)" strokeWidth={1.5} />}
                  <circle
                    cx={x}
                    cy={y}
                    r={r}
                    fill={isSel ? 'var(--magenta)' : 'var(--cyan)'}
                    fillOpacity={isSel || isActive ? 1 : 0.4 + d.score / 170}
                    stroke={isActive && !isSel ? 'var(--ink)' : 'var(--bg)'}
                    strokeWidth={1.5}
                    className={animate ? 'radar-blip' : undefined}
                    style={{ ['--d' as string]: delay(p) }}
                  />
                </g>
              );
            })}

          {/* lotniska wylotu */}
          {geo.home.map(({ a, base }) => {
            const [x, y] = scr(base);
            // podpisy lotnisk wylotu rozstawione tak, żeby się nie nachodziły (KTW i KRK leżą blisko siebie)
            const [dx, dy, anchor] = HOME_LABEL[a.code] ?? [7, 4, 'start'];
            return (
              <g key={a.code} aria-hidden="true">
                <circle cx={x} cy={y} r={4} fill="var(--ink)" stroke="var(--bg)" strokeWidth={2} />
                <text
                  x={x + dx}
                  y={y + dy}
                  textAnchor={anchor}
                  fontSize={11}
                  className="fill-ink-2 font-mono"
                  paintOrder="stroke"
                  stroke="var(--bg)"
                  strokeWidth={3}
                >
                  {a.code}
                </text>
              </g>
            );
          })}

          {/* etykiety */}
          {geo.points.map((p) => {
            const l = labels.get(p.a.code);
            if (!l) return null;
            const isSel = selected?.destination.code === p.a.code;
            return (
              <text
                key={`l-${p.a.code}`}
                x={l.x}
                y={l.y}
                textAnchor={l.anchor}
                fontSize={13}
                className={`pointer-events-none font-mono ${animate ? 'radar-blip' : ''}`}
                style={{ ['--d' as string]: `calc(${delay(p)} + 0.1s)` }}
                paintOrder="stroke"
                stroke="var(--bg)"
                strokeWidth={3.5}
                strokeLinejoin="round"
              >
                <tspan fill={isSel ? 'var(--magenta)' : p.deal ? 'var(--ink)' : 'var(--ink-2)'} fontWeight={isSel ? 700 : 500}>
                  {p.a.city}
                </tspan>
                {tempMode ? (
                  tempOf(p) != null && (
                  <tspan fill={isSel ? 'var(--magenta)' : 'var(--ink-2)'} dx={5}>
                    {Math.round(tempOf(p)!)}°{iconOf(p.a.code)}
                  </tspan>
                  )
                ) : (
                  p.deal && (
                    <tspan fill={isSel ? 'var(--magenta)' : 'var(--cyan)'} dx={5}>
                      {Math.round(p.deal.price)}
                    </tspan>
                  )
                )}
              </text>
            );
          })}
        </svg>
      )}

      {/* podpowiedź: lotnisko pod kursorem */}
      {activePoint && size && (() => {
        const [x, y] = scr(activePoint.base);
        const below = y < 150;
        const left = Math.min(Math.max(x - 130, 8), size.w - 268);
        const d = activePoint.deal;
        return (
          <div
            className="pointer-events-none absolute z-10 w-[260px] rounded-lg border border-line-2 bg-panel/95 px-3 py-2 text-sm shadow-lg backdrop-blur"
            style={below ? { left, top: y + 16 } : { left, bottom: size.h - y + 16 }}
            role="status"
          >
            <p className="flex items-baseline justify-between gap-2">
              <span className="truncate font-semibold text-ink">
                {activePoint.a.city} <span aria-hidden="true">{flagEmoji(activePoint.a.countryCode)}</span>
              </span>
              <span className="shrink-0 font-mono text-[12px] text-ink-2">{activePoint.a.code}</span>
            </p>
            <p className="truncate text-[13px] text-ink-2">Lotnisko {activePoint.a.name}</p>
            <p className="text-[13px] text-muted">
              {activePoint.a.country}, {Math.round(activePoint.dist).toLocaleString('pl-PL')} km od{' '}
              <span className="font-mono text-[12px]">{activePoint.near}</span>
            </p>
            {d ? (
              <p className="mt-1 text-ink-2">
                od <span className="font-semibold text-cyan">{money(d.price)}</span>
                <span className="ml-2 text-green">−{pct(d.discount)}</span>
                {d.hotel && (
                  <span className="ml-2 text-[13px] text-muted">
                    z hotelem {d.hotel.exact ? '' : 'ok. '}
                    {money(d.hotel.perPerson)}
                    {d.hotel.discount != null && d.hotel.discount >= 0.05 && ` (−${pct(d.hotel.discount)})`}
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-1 text-muted">Brak okazji przy tych filtrach</p>
            )}
          </div>
        );
      })()}

      {/* przybliżanie */}
      {size && (
        <div className="absolute right-2.5 top-2.5 z-10 flex flex-col overflow-hidden rounded-lg border border-line-2 bg-panel/90 backdrop-blur">
          {[
            { label: 'Przybliż mapę', icon: <Plus size={16} />, on: () => zoomAt(1.6, size.w / 2, size.h / 2), off: view.k >= MAX_ZOOM },
            { label: 'Oddal mapę', icon: <Minus size={16} />, on: () => zoomAt(1 / 1.6, size.w / 2, size.h / 2), off: view.k <= 1 },
            { label: 'Pokaż całą mapę', icon: <Scan size={15} />, on: () => setView({ k: 1, x: 0, y: 0 }), off: view.k <= 1 },
          ].map((b) => (
            <button
              key={b.label}
              type="button"
              onClick={b.on}
              disabled={b.off}
              aria-label={b.label}
              title={b.label}
              className="grid size-8 place-items-center border-b border-line text-ink-2 last:border-b-0 hover:text-cyan disabled:opacity-35 disabled:hover:text-ink-2"
            >
              {b.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
