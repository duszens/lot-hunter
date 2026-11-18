import { useMemo, useState } from 'react';
import { dayShort, money } from '../lib/format';

/**
 * Kalendarz cen jednego kierunku: słupek = najtańszy lot danego dnia.
 * Linia przerywana = typowa cena. Wybrany dzień wyróżniony kolorem.
 */
export function PriceChart({
  title,
  prices,
  typical,
  selected,
}: {
  title: string;
  prices: { date: string; price: number }[];
  typical: number | null;
  selected: string | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 120;
  const pad = { t: 8, b: 18 };

  const { bars, max, months } = useMemo(() => {
    const max = Math.max(...prices.map((p) => p.price), typical ?? 0) * 1.08;
    const months: { x: number; label: string }[] = [];
    let lastM = '';
    prices.forEach((p, i) => {
      const m = p.date.slice(0, 7);
      if (m !== lastM) {
        months.push({
          x: i,
          label: new Intl.DateTimeFormat('pl-PL', { month: 'short', timeZone: 'UTC' })
            .format(new Date(`${m}-15T12:00:00Z`))
            .replace('.', ''),
        });
        lastM = m;
      }
    });
    return { bars: prices, max, months };
  }, [prices, typical]);

  if (!prices.length) return <p className="text-sm text-muted">Brak cen dla tego kierunku.</p>;

  const step = W / bars.length;
  const bw = Math.max(step - 2, 1); // 2px przerwy między słupkami
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const base = H - pad.b;
  const hv = hover != null ? bars[hover] : null;
  const minPrice = Math.min(...bars.map((b) => b.price));

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-mono text-[13px] font-semibold text-ink-2">{title}</span>
        <span className="text-muted">
          {hv ? (
            <>
              {dayShort(hv.date)}: <span className="font-semibold text-ink">{money(hv.price)}</span>
            </>
          ) : (
            <>
              od <span className="font-semibold text-ink">{money(minPrice)}</span>
              {typical != null && <>, zwykle {money(typical)}</>}
            </>
          )}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-24 w-full touch-none"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title}: ceny od ${money(minPrice)}${typical ? `, typowo ${money(typical)}` : ''}`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.floor(((e.clientX - r.left) / r.width) * bars.length);
          setHover(i >= 0 && i < bars.length ? i : null);
        }}
      >
        {bars.map((b, i) => {
          const top = y(b.price);
          const isSel = b.date === selected;
          const h = Math.max(base - top, 2);
          const rx = Math.min(2, bw / 2);
          return (
            <path
              key={b.date}
              d={`M${i * step + 1},${base} V${base - h + rx} q0,-${rx} ${rx},-${rx} h${bw - 2 * rx} q${rx},0 ${rx},${rx} V${base} Z`}
              fill={isSel ? 'var(--magenta)' : hover === i ? 'var(--bar-hover)' : 'var(--bar)'}
              stroke="none"
              strokeWidth={isSel ? 1 : 0}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        {typical != null && (
          <line
            x1={0}
            x2={W}
            y1={y(typical)}
            y2={y(typical)}
            stroke="var(--ink-2)"
            strokeDasharray="4 4"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <line x1={0} x2={W} y1={base} y2={base} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative h-4 text-[11px] text-muted">
        {months.map((m) => (
          <span key={m.x} className="absolute" style={{ left: `${(m.x / bars.length) * 100}%` }}>
            {m.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
