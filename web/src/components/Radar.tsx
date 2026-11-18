import { useMemo, useState } from 'react';
import type { Deal, GeoAirport } from '../lib/api';
import { money, pct } from '../lib/format';

/**
 * Radar kierunków w stylu wyświetlacza nawigacyjnego.
 * Rzut azymutalny równoodległościowy ze środkiem między KTW i KRK:
 * kierunek na radarze = kierunek geograficzny, a najkrótsza trasa to linia prosta od środka.
 */

const R_MAX = 420;
const RAD = Math.PI / 180;

function polar(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  const φ1 = from.lat * RAD;
  const φ2 = to.lat * RAD;
  const Δλ = (to.lon - from.lon) * RAD;
  const h = Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const dist = 12742 * Math.asin(Math.sqrt(h));
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const bearing = (Math.atan2(y, x) / RAD + 360) % 360;
  return { dist, bearing };
}

interface Point {
  code: string;
  city: string;
  x: number;
  y: number;
  dist: number;
  bearing: number;
  deal: Deal | null;
}

export function Radar({
  origins,
  destinations,
  deals,
  selected,
  hoverCode,
  onHover,
  onPick,
  animate,
}: {
  origins: GeoAirport[];
  destinations: GeoAirport[];
  deals: Deal[];
  selected: Deal | null;
  hoverCode: string | null;
  onHover: (code: string | null) => void;
  onPick: (code: string) => void;
  animate: boolean;
}) {
  const [focus, setFocus] = useState<string | null>(null);

  const geo = useMemo(() => {
    const o = origins.filter((a) => a.lat != null && a.lon != null);
    if (!o.length) return null;
    const center = {
      lat: o.reduce((s, a) => s + a.lat!, 0) / o.length,
      lon: o.reduce((s, a) => s + a.lon!, 0) / o.length,
    };
    const raw = destinations
      .filter((d) => d.lat != null && d.lon != null)
      .map((d) => ({ d, ...polar(center, { lat: d.lat!, lon: d.lon! }) }));
    const maxDist = Math.max(1500, ...raw.map((r) => r.dist)) * 1.04;
    // skala pierwiastkowa rozsuwa gęste kierunki blisko Polski
    const scale = (km: number) => R_MAX * Math.pow(km / maxDist, 0.58);
    const project = (dist: number, bearing: number) => ({
      x: scale(dist) * Math.sin(bearing * RAD),
      y: -scale(dist) * Math.cos(bearing * RAD),
    });

    const bestByCode = new Map<string, Deal>();
    for (const d of deals) {
      const cur = bestByCode.get(d.destination.code);
      if (!cur || d.score > cur.score) bestByCode.set(d.destination.code, d);
    }

    const points: Point[] = raw.map(({ d, dist, bearing }) => ({
      code: d.code,
      city: d.city,
      dist,
      bearing,
      ...project(dist, bearing),
      deal: bestByCode.get(d.code) ?? null,
    }));

    const rings = [250, 500, 1000, 2000, 3000, 4000, 5000].filter((km) => km < maxDist * 0.98);
    return { points, rings, scale, project, center };
  }, [origins, destinations, deals]);

  // etykiety bez nachodzenia: najpierw najlepsze okazje, potem reszta
  const labels = useMemo(() => {
    if (!geo) return new Map<string, { x: number; y: number; anchor: 'start' | 'end' }>();
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const out = new Map<string, { x: number; y: number; anchor: 'start' | 'end' }>();
    const must = new Set([selected?.destination.code, hoverCode, focus].filter(Boolean) as string[]);
    const order = geo.points
      .filter((p) => p.deal || must.has(p.code))
      .sort((a, b) => Number(must.has(b.code)) - Number(must.has(a.code)) || (b.deal?.score ?? 0) - (a.deal?.score ?? 0));
    for (const p of order) {
      const text = p.deal ? `${p.city} ${Math.round(p.deal.price)}` : p.city;
      const w = text.length * 11.6 + 10;
      const h = 22;
      const anchor = p.x > 230 ? 'end' : 'start';
      const x = anchor === 'start' ? p.x + 11 : p.x - 11;
      const box = { x1: anchor === 'start' ? x : x - w, x2: anchor === 'start' ? x + w : x, y1: p.y - h / 2, y2: p.y + h / 2 };
      const hit = placed.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1);
      if (hit && !must.has(p.code)) continue;
      if (!must.has(p.code) && out.size >= 16) continue;
      placed.push(box);
      out.set(p.code, { x, y: p.y + 6, anchor });
    }
    return out;
  }, [geo, selected, hoverCode, focus]);

  if (!geo) return <div className="aspect-square w-full animate-pulse rounded-full bg-panel" />;

  const active = hoverCode ?? focus;
  const activePoint = active ? geo.points.find((p) => p.code === active) : null;
  const selPoint = selected ? geo.points.find((p) => p.code === selected.destination.code) : null;
  const dealCount = geo.points.filter((p) => p.deal).length;

  return (
    <div className="relative">
      <svg
        viewBox="-500 -500 1000 1000"
        className="block h-auto w-full select-none"
        role="group"
        aria-label={`Radar kierunków: ${dealCount} miejsc z okazjami, ${geo.points.length} wszystkich kierunków`}
      >
        <defs>
          <radialGradient id="radar-bg" cx="0" cy="0" r="460" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#173041" />
            <stop offset="1" stopColor="#0e151c" />
          </radialGradient>
          <linearGradient id="sweep-fade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--cyan)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--cyan)" stopOpacity="0.28" />
          </linearGradient>
        </defs>

        <circle r={R_MAX + 30} fill="url(#radar-bg)" />

        {/* pierścienie odległości */}
        {geo.rings.map((km, i) => (
          <g key={km}>
            <circle r={geo.scale(km)} fill="none" stroke="var(--line-2)" strokeWidth={1} strokeDasharray={km >= 1000 ? 'none' : '2 5'} />
            {(i === geo.rings.length - 1 || geo.scale(geo.rings[i + 1]) - geo.scale(km) > 80) && km >= 500 && (
            <text
              x={geo.scale(km) * Math.sin(78 * RAD) + 4}
              y={-geo.scale(km) * Math.cos(78 * RAD) - 4}
              className="fill-muted font-mono"
              fontSize={16}
            >
              {km.toLocaleString('pl-PL')} km
            </text>
            )}
          </g>
        ))}

        {/* róża kierunków */}
        <circle r={R_MAX + 30} fill="none" stroke="var(--line-2)" strokeWidth={1.5} />
        {Array.from({ length: 72 }, (_, i) => {
          const a = i * 5;
          const long = a % 30 === 0;
          const r1 = R_MAX + 30;
          const r2 = r1 - (long ? 14 : 6);
          return (
            <line
              key={a}
              x1={r1 * Math.sin(a * RAD)}
              y1={-r1 * Math.cos(a * RAD)}
              x2={r2 * Math.sin(a * RAD)}
              y2={-r2 * Math.cos(a * RAD)}
              stroke={long ? 'var(--muted)' : 'var(--line-2)'}
              strokeWidth={long ? 1.5 : 1}
            />
          );
        })}
        {[
          ['N', 0],
          ['E', 90],
          ['S', 180],
          ['W', 270],
        ].map(([l, a]) => (
          <text
            key={l as string}
            x={(R_MAX + 54) * Math.sin((a as number) * RAD)}
            y={-(R_MAX + 54) * Math.cos((a as number) * RAD) + 7}
            textAnchor="middle"
            className="fill-ink-2 font-mono"
            fontSize={20}
            fontWeight={600}
          >
            {l}
          </text>
        ))}

        {/* wskazówka radaru (raz, po wczytaniu) */}
        {animate && (
          <g className="radar-sweep" aria-hidden="true">
            <path d={`M0 0 L0 ${-(R_MAX + 28)} A${R_MAX + 28} ${R_MAX + 28} 0 0 0 ${-(R_MAX + 28) * Math.sin(40 * RAD)} ${-(R_MAX + 28) * Math.cos(40 * RAD)} Z`} fill="url(#sweep-fade)" />
            <line x1={0} y1={0} x2={0} y2={-(R_MAX + 28)} stroke="var(--cyan)" strokeWidth={2} strokeOpacity={0.8} />
          </g>
        )}

        {/* wybrana trasa — purpurowa linia */}
        {selPoint && (
          <g aria-hidden="true">
            <line x1={0} y1={0} x2={selPoint.x} y2={selPoint.y} stroke="var(--magenta)" strokeWidth={3} strokeLinecap="round" />
            <circle cx={selPoint.x} cy={selPoint.y} r={13} fill="none" stroke="var(--magenta)" strokeWidth={2} />
          </g>
        )}
        {activePoint && activePoint !== selPoint && (
          <line x1={0} y1={0} x2={activePoint.x} y2={activePoint.y} stroke="var(--cyan)" strokeWidth={1.5} strokeDasharray="4 5" aria-hidden="true" />
        )}

        {/* kierunki bez okazji */}
        {geo.points
          .filter((p) => !p.deal)
          .map((p) => (
            <circle
              key={p.code}
              cx={p.x}
              cy={p.y}
              r={3.2}
              fill="var(--bg)"
              stroke="var(--muted)"
              strokeWidth={1.3}
              className={animate ? 'radar-blip' : undefined}
              style={{ ['--d' as string]: `${(p.bearing / 360) * 1.9}s` }}
              onPointerEnter={() => onHover(p.code)}
              onPointerLeave={() => onHover(null)}
            >
              <title>{`${p.city}: brak okazji przy tych filtrach`}</title>
            </circle>
          ))}

        {/* kierunki z okazjami */}
        {geo.points
          .filter((p) => p.deal)
          .sort((a, b) => a.deal!.score - b.deal!.score)
          .map((p) => {
            const d = p.deal!;
            const isSel = selected?.destination.code === p.code;
            const isActive = active === p.code;
            const r = 5 + Math.min(Math.max(d.discount, 0), 0.75) * 9;
            return (
              <g
                key={p.code}
                role="button"
                tabIndex={0}
                aria-label={`${p.city}: od ${money(d.price)}, ${pct(d.discount)} taniej niż zwykle`}
                className="cursor-pointer outline-none"
                onPointerEnter={() => onHover(p.code)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => setFocus(p.code)}
                onBlur={() => setFocus(null)}
                onClick={() => onPick(p.code)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPick(p.code);
                  }
                }}
              >
                <circle cx={p.x} cy={p.y} r={Math.max(r + 8, 16)} fill="transparent" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={isSel ? 'var(--magenta)' : 'var(--cyan)'}
                  fillOpacity={isSel || isActive ? 1 : 0.35 + d.score / 160}
                  stroke={isActive && !isSel ? 'var(--ink)' : 'var(--bg)'}
                  strokeWidth={2}
                  className={animate ? 'radar-blip' : undefined}
                  style={{ ['--d' as string]: `${(p.bearing / 360) * 1.9}s` }}
                />
              </g>
            );
          })}

        {/* etykiety */}
        {geo.points.map((p) => {
          const l = labels.get(p.code);
          if (!l) return null;
          const isSel = selected?.destination.code === p.code;
          return (
            <text
              key={`l-${p.code}`}
              x={l.x}
              y={l.y}
              textAnchor={l.anchor}
              fontSize={19}
              className={`pointer-events-none font-mono ${animate ? 'radar-blip' : ''}`}
              style={{ ['--d' as string]: `${(p.bearing / 360) * 1.9 + 0.1}s` }}
              paintOrder="stroke"
              stroke="var(--bg)"
              strokeWidth={5}
              strokeLinejoin="round"
            >
              <tspan fill={isSel ? 'var(--magenta)' : p.deal ? 'var(--ink)' : 'var(--ink-2)'} fontWeight={isSel ? 700 : 500}>
                {p.city}
              </tspan>
              {p.deal && (
                <tspan fill={isSel ? 'var(--magenta)' : 'var(--cyan)'} dx={7}>
                  {Math.round(p.deal.price)}
                </tspan>
              )}
            </text>
          );
        })}

        {/* środek: KTW i KRK */}
        <circle r={7} fill="var(--ink)" stroke="var(--bg)" strokeWidth={3} />
        <text y={30} textAnchor="middle" fontSize={16} className="fill-ink-2 font-mono" paintOrder="stroke" stroke="var(--bg)" strokeWidth={4}>
          {origins.map((o) => o.code).join(' ')}
        </text>
      </svg>

      {/* opis aktywnego punktu */}
      {activePoint && (
        <div className="pointer-events-none absolute left-3 top-3 max-w-[16rem] rounded-lg border border-line-2 bg-panel/95 px-3 py-2 text-sm shadow-lg backdrop-blur">
          <p className="font-semibold text-ink">{activePoint.city}</p>
          <p className="text-muted">
            {Math.round(activePoint.dist).toLocaleString('pl-PL')} km, kurs {String(Math.round(activePoint.bearing)).padStart(3, '0')}°
          </p>
          {activePoint.deal ? (
            <p className="mt-1 text-ink-2">
              od <span className="font-semibold text-cyan">{money(activePoint.deal.price)}</span>
              <span className="ml-2 text-green">−{pct(activePoint.deal.discount)}</span>
            </p>
          ) : (
            <p className="mt-1 text-muted">Brak okazji przy tych filtrach</p>
          )}
        </div>
      )}
    </div>
  );
}
