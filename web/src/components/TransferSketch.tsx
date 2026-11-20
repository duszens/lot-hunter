/**
 * Lekki szkic dojazdu (SVG, bez mapy ulic): lotnisko, przystanki, linie dojazdu i hotele.
 * Pokazywany od razu, zanim wczyta się MapLibre (ok. 1 MB i ok. 3 s pracy procesora na telefonie).
 * Mapa ulic ładuje się dopiero po pierwszym ruchu myszy, dotknięciu, przewinięciu albo kliknięciu szkicu.
 */
import type { TransferMode, TransferOption } from '../../../shared/airport-transfers';
import { kmBetween } from '../../../shared/airport-transfers';

export interface SketchPlace {
  name: string;
  lat: number;
  lon: number;
}

const RAIL = new Set<TransferMode>(['train', 'metro', 'tram']);
const W = 640;
const H = 400;
const PAD = 46;

export function TransferSketch({
  airport,
  center,
  rows,
  selected,
  hotel,
  hotels,
  onActivate,
}: {
  airport: SketchPlace;
  center: SketchPlace;
  rows: { o: TransferOption }[];
  selected: number;
  hotel: SketchPlace | null;
  hotels: SketchPlace[];
  onActivate: () => void;
}) {
  const target = hotel ?? center;
  const near = (p: { lat: number; lon: number }) => kmBetween(p.lat, p.lon, target.lat, target.lon) < 20;
  // zakres widoku jak na mapie ulic: lotnisko, cel, wybrany dojazd, bliskie przystanki i hotele
  const pts: { lat: number; lon: number }[] = [airport, target];
  rows.forEach((r, i) => {
    const end = r.o.mode === 'taxi' && hotel ? hotel : r.o;
    if (i === selected || near(end)) pts.push(end);
  });
  for (const h of hotels) if (near(h)) pts.push(h);
  const lat0 = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p.lon * kx);
  const ys = pts.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * PAD) / Math.max(x1 - x0, 1e-3), (H - 2 * PAD) / Math.max(y1 - y0, 1e-3));
  const ox = (W - (x1 - x0) * scale) / 2;
  const oy = (H - (y1 - y0) * scale) / 2;
  const P = (p: { lat: number; lon: number }) => ({ x: ox + (p.lon * kx - x0) * scale, y: H - (oy + (p.lat - y0) * scale) });
  const a = P(airport);

  return (
    <button
      type="button"
      onClick={onActivate}
      className="relative block size-full cursor-pointer bg-[#0b1218] text-left"
      aria-label="Szkic dojazdu z lotniska — kliknij, aby wczytać mapę ulic"
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="size-full" aria-hidden="true">
        <defs>
          <pattern id="sk-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="var(--line)" strokeWidth="1" opacity="0.6" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#sk-grid)" />
        {rows.map((r, i) => {
          const end = P(r.o.mode === 'taxi' && hotel ? hotel : r.o);
          const sel = i === selected;
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={end.x}
              y2={end.y}
              stroke={sel ? 'var(--magenta)' : 'var(--muted)'}
              strokeWidth={sel ? 4 : 2.2}
              strokeDasharray={sel || RAIL.has(r.o.mode) ? undefined : '6 6'}
              strokeLinecap="round"
              opacity={sel ? 1 : 0.8}
            />
          );
        })}
        {hotel && rows[selected] && rows[selected].o.mode !== 'taxi' && (
          <line
            x1={P(rows[selected].o).x}
            y1={P(rows[selected].o).y}
            x2={P(hotel).x}
            y2={P(hotel).y}
            stroke="var(--magenta)"
            strokeWidth="3"
            strokeDasharray="1 6"
            strokeLinecap="round"
          />
        )}
        {hotels.map((h) => {
          const p = P(h);
          const sel = hotel?.name === h.name;
          return <circle key={h.name} cx={p.x} cy={p.y} r={sel ? 7 : 5} fill="var(--panel)" stroke={sel ? 'var(--magenta)' : 'var(--ink-2)'} strokeWidth="2.5" />;
        })}
        {rows.map((r, i) => {
          if (r.o.mode === 'taxi') return null;
          const p = P(r.o);
          return <circle key={i} cx={p.x} cy={p.y} r={i === selected ? 6 : 4} fill="var(--panel)" stroke={i === selected ? 'var(--magenta)' : 'var(--muted)'} strokeWidth="2.5" />;
        })}
        <circle cx={P(center).x} cy={P(center).y} r="5" fill="var(--ink)" />
        <circle cx={a.x} cy={a.y} r="8" fill="var(--cyan)" />
        <text x={a.x} y={a.y - 14} textAnchor="middle" className="fill-ink font-mono text-[13px] font-semibold">
          ✈ {airport.name.length > 28 ? `${airport.name.slice(0, 27)}…` : airport.name}
        </text>
        {hotel && (
          <text x={P(hotel).x} y={P(hotel).y - 13} textAnchor="middle" className="fill-ink text-[13px] font-semibold">
            {hotel.name.length > 30 ? `${hotel.name.slice(0, 29)}…` : hotel.name}
          </text>
        )}
      </svg>
      <span className="absolute bottom-2 left-2 rounded-md bg-bg/85 px-2 py-1 text-[12px] text-muted">
        Szkic. Mapa ulic wczyta się po ruchu myszy lub dotknięciu.
      </span>
    </button>
  );
}
