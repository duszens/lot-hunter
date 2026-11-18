import { useEffect, useState } from 'react';
import { BedDouble, TrendingDown } from 'lucide-react';
import { fetchRoute, type Deal, type Leg, type RouteCalendar } from '../lib/api';
import { dayLong, dayShort, flagEmoji, money, nightsLabel, pct, tierLabel, time } from '../lib/format';
import { PriceChart } from './PriceChart';

export const dealDomId = (id: string) => `deal-${id.replace(/[^a-z0-9]/gi, '-')}`;

function LegLine({ leg, label }: { leg: Leg; label: string }) {
  const dep = time(leg.depTime);
  const arr = time(leg.arrTime);
  return (
    <div className="grid grid-cols-[4.2rem_minmax(0,1fr)_auto] items-baseline gap-2 text-[15px]">
      <span className="text-muted">{label}</span>
      <span className="min-w-0">
        <span className="font-semibold text-ink">{dayShort(leg.date)}</span>
        <span className="ml-2 inline-block text-ink-2">
          <span className="font-mono text-[13px]">{leg.from}</span> {dep}
          <span className="mx-1 text-muted">–</span>
          <span className="font-mono text-[13px]">{leg.to}</span> {arr}
        </span>
      </span>
      <span className="text-muted tabular-nums">{money(leg.price)}</span>
    </div>
  );
}

export function DealRow({
  deal,
  open,
  highlighted,
  onToggle,
  onHover,
}: {
  deal: Deal;
  open: boolean;
  highlighted: boolean;
  onToggle: () => void;
  onHover: (code: string | null) => void;
}) {
  const [cal, setCal] = useState<RouteCalendar | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const d = deal;
  const backCode = d.returnTo?.code;

  useEffect(() => {
    if (!open || cal) return;
    fetchRoute(d.origin.code, d.destination.code, backCode)
      .then(setCal)
      .catch((e: Error) => setErr(e.message));
  }, [open, cal, d.origin.code, d.destination.code, backCode]);

  const domId = dealDomId(d.id);
  const otherAirport = d.returnTo && d.returnTo.code !== d.origin.code;

  return (
    <li
      id={domId}
      className={`relative scroll-mt-16 border-b lg:scroll-mt-[14rem] border-line transition-colors ${
        open ? 'bg-panel-2' : highlighted ? 'bg-panel-2/60' : ''
      }`}
      onPointerEnter={() => onHover(d.destination.code)}
      onPointerLeave={() => onHover(null)}
    >
      {open && <span className="absolute inset-y-0 left-0 w-[3px] bg-magenta" aria-hidden="true" />}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`${domId}-more`}
        className="grid w-full grid-cols-[4.2rem_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3.5 text-left sm:px-5"
      >
        <span className={`pt-0.5 font-mono text-[19px] font-semibold leading-none tabular-nums text-green`}>
          −{pct(d.discount)}
        </span>

        <span className="min-w-0">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[19px] font-bold leading-tight text-ink">{d.destination.city}</span>
            <span className="text-sm" aria-hidden="true">
              {flagEmoji(d.destination.countryCode)}
            </span>
          </span>
          <span className="mt-1 block text-[15px] text-ink-2 sm:truncate">
            <span className="whitespace-nowrap">{dayShort(d.outbound.date)}</span>
            {d.inbound && (
              <>
                <span className="mx-1.5 text-muted">do</span>
                <span className="whitespace-nowrap">{dayShort(d.inbound.date)}</span>
                <span className="ml-2 whitespace-nowrap text-muted">{nightsLabel(d.nights ?? 0)}</span>
              </>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">
            z <span className="font-mono">{d.origin.code}</span>
            {otherAirport && (
              <>
                , powrót do <span className="font-mono">{d.returnTo!.code}</span>
              </>
            )}
            {d.outbound.carrier && <span>, {d.outbound.carrier}</span>}
          </span>
        </span>

        <span className="text-right">
          <span className="block text-[22px] font-extrabold leading-none tracking-tight text-ink tabular-nums">
            {money(d.price)}
          </span>
          <span className="mt-1.5 block text-[13px] text-muted">
            zwykle <s className="tabular-nums">{money(d.typicalPrice)}</s>
          </span>
          {d.priceDrop >= 5 && (
            <span className="mt-1 flex items-center justify-end gap-1 text-[13px] font-semibold text-amber">
              <TrendingDown size={13} aria-hidden="true" />
              {money(d.priceDrop)} mniej
            </span>
          )}
        </span>
      </button>

      {open && (
        <div id={`${domId}-more`} className="space-y-5 px-4 pb-5 sm:px-5">
          <div className="space-y-1.5 rounded-lg border border-line bg-bg/60 p-3">
            <LegLine leg={d.outbound} label="Wylot" />
            {d.inbound && <LegLine leg={d.inbound} label="Powrót" />}
            <p className="pt-1 text-[13px] text-muted">
              {tierLabel[d.tier]}: {pct(d.discount)} taniej niż typowa cena tej trasy ({money(d.typicalPrice)})
              {d.distanceKm ? `, ${d.distanceKm.toLocaleString('pl-PL')} km` : ''}.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {err && <p className="text-sm text-muted">Nie udało się wczytać kalendarza cen: {err}</p>}
            {!cal && !err && <div className="h-32 animate-pulse rounded-lg bg-panel-3 sm:col-span-2" />}
            {cal && (
              <>
                <PriceChart
                  title={`${d.origin.code} – ${d.destination.code}`}
                  prices={cal.outbound.prices}
                  typical={cal.outbound.typical}
                  selected={d.outbound.date}
                />
                {d.inbound && (
                  <PriceChart
                    title={`${d.destination.code} – ${d.returnTo?.code ?? d.origin.code}`}
                    prices={cal.inbound.prices}
                    typical={cal.inbound.typical}
                    selected={d.inbound.date}
                  />
                )}
              </>
            )}
          </div>

          {d.stay && d.stay.nights > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3">
              <p className="flex items-start gap-2 text-[15px] text-ink-2">
                <BedDouble size={17} className="mt-0.5 shrink-0 text-cyan" aria-hidden="true" />
                <span>
                  Nocleg od <span className="font-semibold text-ink">{dayLong(d.stay.checkIn)}</span> do{' '}
                  <span className="font-semibold text-ink">{dayLong(d.stay.checkOut)}</span>
                </span>
              </p>
              <div className="flex gap-2">
                {d.hotelLinks.map((h) => (
                  <a
                    key={h.label}
                    href={h.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-line-2 px-3 py-1.5 text-sm font-semibold text-ink hover:border-cyan"
                  >
                    {h.label}
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {d.bookLink && (
              <a
                href={d.bookLink}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-cyan px-4 py-2 text-[15px] font-bold text-bg hover:brightness-110"
              >
                {d.inbound && d.bookLink !== d.outbound.link ? 'Zarezerwuj oba loty' : 'Zarezerwuj wylot'}
              </a>
            )}
            {d.inbound && d.bookLink === d.outbound.link && d.inbound.link && (
              <a
                href={d.inbound.link}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-cyan px-4 py-2 text-[15px] font-bold text-cyan hover:bg-cyan/10"
              >
                Zarezerwuj powrót
              </a>
            )}
            <span className="text-[13px] text-muted">Cena za osobę, bez bagażu rejestrowanego.</span>
          </div>
        </div>
      )}
    </li>
  );
}
