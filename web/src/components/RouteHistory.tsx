/**
 * Jak zmieniała się cena trasy: najtańszy lot w jedną stronę (dowolny termin) w kolejnych dniach obserwacji,
 * z najniższą i średnią ceną i oceną „najniżej od X dni”. Dane: data/history.json (zapis raz dziennie przy skanie).
 */
import { useEffect, useState } from 'react';
import { fetchHistory } from '../lib/api';
import { LEAD_LABELS, leadAdvice, priceForecast, routeTrend, type HistoryFile, type RouteTrend } from '../../../shared/route-history';
import type { Deal } from '../../../shared/engine';
import { diffDays } from '../../../shared/dates';
import { dayShort, money } from '../lib/format';

const W = 640;
const H = 90;

export const lowLabel = (t: RouteTrend) =>
  t.allTimeLow ? `najniżej od ${t.lowestForDays} dni obserwacji` : t.lowestForDays != null && t.lowestForDays >= 7 ? `najniżej od ${t.lowestForDays} dni` : null;

export function useRouteTrend(key: string | null) {
  const [t, setT] = useState<RouteTrend | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    fetchHistory().then((f) => live && setT(routeTrend(f, key)));
    return () => {
      live = false;
    };
  }, [key]);
  return t;
}

export function useHistoryFile() {
  const [f, setF] = useState<HistoryFile | null>(null);
  useEffect(() => {
    let live = true;
    fetchHistory().then((x) => live && setF(x));
    return () => {
      live = false;
    };
  }, []);
  return f;
}

/**
 * Prognoza „spadnie czy wzrośnie?” z historii zmian cen podobnych lotów (ta sama odległość do wylotu i podobna cena
 * względem typowej). Pokazywana tylko, gdy obserwacji jest dość (server/src/forecast.ts).
 */
export function PriceForecastLine({ deal: d }: { deal: Deal }) {
  const f = useHistoryFile();
  const legs = [d.outbound, ...(d.inbound ? [d.inbound] : [])];
  if (legs.some((l) => l.via || l.stops)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const p = priceForecast(
    f,
    legs.map((l) => ({ key: `${l.from}-${l.to}`, date: l.date, price: l.price })),
    today,
  );
  if (!p) return null;
  const down = Math.round(p.pDown * 100);
  const up = Math.round(p.pUp * 100);
  return (
    <div className="space-y-1.5 pl-[23px]">
      <p className="text-ink-2">
        <span className="font-semibold text-ink">Prognoza: </span>
        <span className={p.verdict === 'buy' ? 'text-amber' : p.verdict === 'wait' ? 'text-green' : ''}>{p.text}</span>
      </p>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-panel-3" role="img" aria-label={`Taniej o 5% lub więcej: ${down}%, drożej o 5% lub więcej: ${up}%`}>
        <span style={{ width: `${down}%`, background: 'var(--green)' }} />
        <span className="flex-1" />
        <span style={{ width: `${up}%`, background: 'var(--amber)' }} />
      </div>
      <p className="flex justify-between text-[12px] text-muted">
        <span>taniej o 5%+: {down}%</span>
        <span>drożej o 5%+: {up}%</span>
      </p>
      <p className="text-[12px] text-muted">
        Z {p.n.toLocaleString('pl-PL')}+ obserwacji podobnych lotów (podobna cena względem typowej, tyle samo dni do wylotu). To
        statystyka, nie gwarancja.
      </p>
    </div>
  );
}

/** Etykieta na liście okazji: „kupuj” / „można poczekać” z prognozy (tylko przy wyraźnym werdykcie). */
export function ForecastBadge({ deal: d }: { deal: Deal }) {
  const f = useHistoryFile();
  const legs = [d.outbound, ...(d.inbound ? [d.inbound] : [])];
  if (!f?.forecast || legs.some((l) => l.via || l.stops)) return null;
  const p = priceForecast(
    f,
    legs.map((l) => ({ key: `${l.from}-${l.to}`, date: l.date, price: l.price })),
    new Date().toISOString().slice(0, 10),
  );
  if (!p || p.verdict === 'hold') return null;
  const buy = p.verdict === 'buy';
  return (
    <span
      className={`mt-1 block text-[13px] font-semibold ${buy ? 'text-amber' : 'text-green'}`}
      title={`Prognoza na ${p.horizon} dni: taniej o 5%+ w ${Math.round(p.pDown * 100)}%, drożej w ${Math.round(p.pUp * 100)}% podobnych przypadków`}
    >
      {buy ? 'prognoza: kupuj' : 'prognoza: można czekać'}
    </span>
  );
}

/** Cena a czas do wylotu: słupki (mediana ceny względem typowej) i porada dla tego lotu. */
export function LeadCurve({ origin, dest, outDate }: { origin: string; dest: string; outDate: string }) {
  const f = useHistoryFile();
  const days = diffDays(new Date().toISOString().slice(0, 10), outDate);
  const a = leadAdvice(f, `${origin}-${dest}`, days);
  if (!a) return null;
  const max = Math.max(...a.ratios.map((r) => r ?? 0), 1.2);
  return (
    <figure className="min-w-0 sm:col-span-2">
      <figcaption className="mb-1.5 text-sm">
        <span className="font-mono text-[13px] font-semibold text-ink-2">
          {origin} – {dest}
        </span>{' '}
        <span className="text-muted">cena a czas do wylotu (względem typowej ceny)</span>
      </figcaption>
      <ol className="grid grid-cols-6 items-end gap-1.5" aria-label="Typowa cena lotu w zależności od tego, ile dni zostało do wylotu">
        {a.ratios.map((r, i) => (
          <li key={i} className="flex flex-col items-center gap-1">
            <span className={`text-[12px] tabular-nums ${i === a.bucket ? 'font-bold text-ink' : 'text-muted'}`}>
              {r == null ? '—' : `${r >= 1 ? '+' : '−'}${Math.abs(Math.round((r - 1) * 100))}%`}
            </span>
            <span
              className="w-full rounded-sm"
              style={{
                height: `${r == null ? 2 : Math.max(4, (r / max) * 48)}px`,
                background: i === a.bucket ? 'var(--magenta)' : r != null && r > 1.1 ? 'var(--amber)' : 'var(--bar)',
              }}
            />
            <span className={`text-center text-[11px] leading-tight ${i === a.bucket ? 'font-semibold text-ink' : 'text-muted'}`}>{LEAD_LABELS[i]}</span>
          </li>
        ))}
      </ol>
      <p className={`mt-1.5 text-[13px] ${a.tone === 'buy' ? 'text-amber' : 'text-ink-2'}`}>
        {a.text} <span className="text-muted">Twój wylot: za {days} dni (wyróżniony).</span>
      </p>
    </figure>
  );
}

export function RouteHistory({ origin, dest }: { origin: string; dest: string }) {
  const t = useRouteTrend(`${origin}-${dest}`);
  const [hover, setHover] = useState<number | null>(null);
  if (!t) return null;
  const { points } = t;
  const lo = Math.min(...points.map((p) => p.price)) * 0.92;
  const hi = Math.max(...points.map((p) => p.price)) * 1.04;
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => 6 + (H - 12) * (1 - (v - lo) / Math.max(1, hi - lo));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const minI = points.findIndex((p) => p.day === t.minDay);
  const hv = hover != null ? points[hover] : null;
  const low = lowLabel(t);
  return (
    <figure className="min-w-0 sm:col-span-2">
      <figcaption className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span>
          <span className="font-mono text-[13px] font-semibold text-ink-2">
            {origin} – {dest}
          </span>{' '}
          <span className="text-muted">najtańszy bilet w kolejnych dniach</span>
        </span>
        <span className="text-muted">
          {hv ? (
            <>
              {dayShort(hv.day)}: <span className="font-semibold text-ink">{money(hv.price)}</span>
            </>
          ) : (
            <>
              teraz <span className="font-semibold text-ink">{money(t.now)}</span>, najniżej {money(t.min)}, średnio {money(t.avg)}
            </>
          )}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-20 w-full touch-none"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Cena trasy ${origin}–${dest} w ostatnich dniach: teraz ${money(t.now)}, najniżej ${money(t.min)}, średnio ${money(t.avg)}`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
          setHover(i >= 0 && i < points.length ? i : null);
        }}
      >
        <line x1={0} x2={W} y1={y(t.avg)} y2={y(t.avg)} stroke="var(--ink-2)" strokeDasharray="4 4" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={path} fill="none" stroke="var(--cyan)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="var(--line-2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* punkty jako HTML: w SVG z preserveAspectRatio="none" kółka by się rozciągały */}
      <div className="relative -mt-20 h-20" aria-hidden="true">
        {[minI, points.length - 1].map((i) => (
          <span
            key={i}
            className={`absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${i === points.length - 1 ? 'bg-cyan' : 'bg-green'}`}
            style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(points[i].price) / H) * 100}%` }}
          />
        ))}
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Od {dayShort(points[0].day)}: linia przerywana to średnia, zielony punkt to najniższa cena ({dayShort(t.minDay)}).
        {low && <span className="font-semibold text-green"> Teraz {low}.</span>}
      </p>
    </figure>
  );
}
