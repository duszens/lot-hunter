import { useEffect, useState } from 'react';
import {
  BedDouble,
  CalendarDays,
  Check,
  Clock,
  CloudRain,
  Coins,
  Dices,
  PlaneLanding,
  Share2,
  Smartphone,
  Star,
  Sun,
  TrendingDown,
  Wallet,
  Waves,
} from 'lucide-react';
import { fetchRoute, sharedSlugs, type Deal, type DealHotel, type Leg, type RouteCalendar } from '../lib/api';
import { shareSlug } from '../../../shared/share';
import { dayShort, flagEmoji, money, nightsLabel, pct, tierLabel, time } from '../lib/format';
import { diffDays } from '../../../shared/dates';
import { PriceChart } from './PriceChart';
import { DealExtras } from './DealExtras';
import { RouteMatrix } from './RouteMatrix';
import { ForecastBadge, LeadCurve, PriceForecastLine, RouteHistory } from './RouteHistory';

/** Link do podstrony „Z lotniska do miasta” (opcjonalnie z trasą do hotelu). */
export const airportLink = (code: string, hotel?: { name: string; lat: number | null; lon: number | null }) => {
  const p = new URLSearchParams({ lotnisko: code });
  if (hotel?.lat != null && hotel.lon != null) {
    p.set('hotel', `${hotel.lat},${hotel.lon}`);
    p.set('hn', hotel.name);
  }
  return `?${p}`;
};

const localPrice = (v: number, cur: string) =>
  `${v.toLocaleString('pl-PL', { maximumFractionDigits: v < 10 && v % 1 ? 2 : 0 })} ${cur === 'PLN' ? 'zł' : cur}`;

export const dealDomId = (id: string) => `deal-${id.replace(/[^a-z0-9]/gi, '-')}`;

const MONTHS_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const daysLabel = (n: number) => (n === 1 ? '1 dzień' : `${n} dni`);
const dec = (x: number) => x.toLocaleString('pl-PL', { maximumFractionDigits: 1 });
/** „2,5 dnia”, „1 dzień”, „3 dni” */
const visitDays = (x: number) => (x === 1 ? '1 dzień' : Number.isInteger(x) ? `${x} dni` : `${dec(x)} dnia`);

/** Na miejscu wyraźnie taniej niż w Polsce albo złoty wyraźnie mocniejszy niż rok temu. */
const cheapThere = (d: Deal) => (d.local?.priceLevel != null && d.local.priceLevel <= 0.85) || (d.local?.fx?.change ?? 0) >= 0.05;

/** Dlaczego ta okazja — krótkie powody do „Zaskocz mnie”. */
export function whyThis(d: Deal): string[] {
  const out: string[] = [];
  if (d.discount >= 0.15) out.push(`${pct(d.discount)} taniej niż zwykle (${money(d.price)} zamiast ${money(d.typicalPrice)})`);
  else out.push(`${money(d.price)} za loty`);
  if (d.weather) {
    const w = d.weather;
    const parts = [`${Math.round(w.tmax)}°C w dzień`];
    if (w.sea != null && w.sea >= 18) parts.push(`woda ${Math.round(w.sea)}°C`);
    if (w.dayHours != null) parts.push(`${dec(w.dayHours)} h dnia`);
    out.push(parts.join(', '));
  }
  if (d.onSite && d.onSite.days >= 0.5) out.push(`${visitDays(d.onSite.days)} zwiedzania na miejscu`);
  if (d.leave && d.leave.leave === 0) out.push('bez brania urlopu');
  if (d.local?.priceLevel != null && d.local.priceLevel <= 0.85) out.push(`na miejscu ok. ${pct(1 - d.local.priceLevel)} taniej niż w Polsce`);
  else if (d.local?.fx && d.local.fx.change >= 0.05) out.push(`złoty o ${pct(d.local.fx.change)} mocniejszy niż rok temu`);
  if (d.hotel?.discount != null && d.hotel.discount >= 0.1) out.push(`z hotelem ${pct(d.hotel.discount)} taniej niż zwykle`);
  return out;
}

const clockDay = (local: string) => `${dayShort(local)} ${local.slice(11, 16)}`;
const leaveText = (n: number) => (n === 0 ? 'bez urlopu' : n === 1 ? '1 dzień urlopu' : `${n} dni urlopu`);

/**
 * Kupić teraz czy czekać? Oparte na historii cen tych konkretnych lotów (od kiedy je obserwujemy)
 * i odległości do wylotu — bez zgadywania przyszłości.
 */
function priceAdvice(d: Deal): { tone: 'good' | 'wait' | 'info'; text: string } {
  const legs = [d.outbound, ...(d.inbound ? [d.inbound] : [])];
  const minSeen = legs.reduce((s, l) => s + (l.minSeen ?? l.price), 0);
  const firsts = legs.map((l) => l.firstSeen).filter((x): x is string => Boolean(x)).sort();
  const today = new Date().toISOString().slice(0, 10);
  const watched = firsts.length ? diffDays(firsts[0], today) : 0;
  const toDeparture = diffDays(today, d.outbound.date);
  if (minSeen < d.price - 5) {
    return {
      tone: 'wait',
      text: `Te loty były już tańsze: ${money(minSeen)} (teraz ${money(d.price)}). Cena może jeszcze spaść, ale nie musi.`,
    };
  }
  if (toDeparture <= 21) {
    return { tone: 'good', text: `Do wylotu ${daysLabel(toDeparture)} — bliżej wylotu ceny tanich linii zwykle rosną.` };
  }
  if (watched >= 3) {
    return { tone: 'good', text: `Najniższa cena tych lotów, odkąd je obserwujemy (${daysLabel(watched)}).` };
  }
  return { tone: 'info', text: 'Obserwujemy te loty od niedawna — historia cen będzie dokładniejsza za kilka dni.' };
}

/** Od ilu dni te konkretne loty nie były tańsze (null = były już tańsze albo obserwujemy je krócej niż tydzień). */
export function lowestSince(d: Deal): number | null {
  const legs = [d.outbound, ...(d.inbound ? [d.inbound] : [])];
  const minSeen = legs.reduce((s, l) => s + (l.minSeen ?? l.price), 0);
  if (minSeen < d.price - 1) return null;
  const firsts = legs.map((l) => l.firstSeen).filter((x): x is string => Boolean(x)).sort();
  if (firsts.length < legs.length) return null;
  const days = diffDays(firsts[firsts.length - 1], new Date().toISOString().slice(0, 10));
  return days >= 7 ? days : null;
}

function ShareButton({ deal: d }: { deal: Deal }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    // strona z podglądem (obrazek z trasą) dla najlepszych okazji, dla pozostałych zwykły link
    const slug = shareSlug(d.id);
    const url = new URL(location.href);
    url.search = '';
    if (sharedSlugs.has(slug)) url.pathname = `${url.pathname.replace(/[^/]*$/, '')}o/${slug}.html`;
    else url.searchParams.set('okazja', d.id);
    const text = `${d.destination.city}: ${money(d.price)} ${d.inbound ? 'tam i z powrotem' : 'w jedną stronę'} (−${pct(d.discount)})`;
    try {
      if (navigator.share) await navigator.share({ title: 'Lot Hunter', text, url: url.toString() });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }
    } catch {
      // anulowane udostępnianie
    }
  };
  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-2 text-[15px] font-semibold text-ink-2 hover:border-cyan hover:text-ink"
    >
      {done ? <Check size={15} className="text-green" aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
      {done ? 'Skopiowano link' : 'Udostępnij'}
    </button>
  );
}

const hm = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

function LegLine({ leg, label }: { leg: Leg; label: string }) {
  const dep = time(leg.depTime);
  const arr = time(leg.arrTime);
  if (leg.via) {
    const [a, b] = leg.via.legs;
    const overnight = a.date !== b.date;
    return (
      <div className="space-y-0.5">
        <LegLine leg={{ ...a, via: null }} label={label} />
        <p className={`pl-[4.7rem] text-[13px] ${overnight || leg.via.layoverMin > 8 * 60 ? 'text-amber' : 'text-muted'}`}>
          przesiadka w {leg.via.hub.city} ({leg.via.hub.code}): {hm(leg.via.layoverMin)}
          {overnight ? ', z noclegiem' : ''}
        </p>
        <LegLine leg={{ ...b, via: null }} label="" />
      </div>
    );
  }
  const line = (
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
  if (!leg.stops) return line;
  return (
    <div className="space-y-0.5">
      {line}
      <p className="pl-[4.7rem] text-[13px] text-muted">
        {leg.stops === 1 ? '1 przesiadka' : `${leg.stops} przesiadki`}, jeden bilet{leg.carrier ? ` (${leg.carrier})` : ''} — przewoźnik
        odpowiada za przesiadkę
      </p>
    </div>
  );
}

const typeLabel: Record<string, string> = {
  'Bed and Breakfast': 'B&B',
  'Guest house': 'pensjonat',
  Hostel: 'hostel',
  Inn: 'zajazd',
};

function HotelSection({ deal: d, hotel: h }: { deal: Deal; hotel: DealHotel | null }) {
  if (!d.stay || d.stay.nights < 1) return null;
  const links = (
    <div className="flex flex-wrap gap-2">
      {d.hotelLinks.map((l) => (
        <a
          key={l.label}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg border border-line-2 px-3 py-1.5 text-sm font-semibold text-ink hover:border-cyan"
        >
          {h?.exact ? `Więcej w ${l.label}` : l.label}
        </a>
      ))}
    </div>
  );
  return (
    <section className="rounded-lg border border-line" aria-label="Nocleg">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-3 py-2.5">
        <p className="flex items-start gap-2 text-[15px] text-ink-2">
          <BedDouble size={17} className="mt-0.5 shrink-0 text-ink-2" aria-hidden="true" />
          <span>
            Nocleg <span className="font-semibold text-ink">{dayShort(d.stay.checkIn)}</span> –{' '}
            <span className="font-semibold text-ink">{dayShort(d.stay.checkOut)}</span>
            <span className="ml-1.5 text-muted">{nightsLabel(d.stay.nights)}, pokój 2-os.</span>
          </span>
        </p>
        {h && (
          <p className="text-[15px] text-ink-2">
            Lot + hotel{' '}
            <span className="font-bold text-ink tabular-nums">
              {h.exact ? '' : 'ok. '}
              {money(h.perPerson)}
            </span>{' '}
            <span className="text-muted">na osobę</span>
          </p>
        )}
      </header>

      {h && h.typicalPerPerson != null && h.discount != null && (
        <p className="border-b border-line px-3 py-2 text-[13px] text-muted">
          {h.discount >= 0.05 ? (
            <>
              Cały wyjazd <span className="font-semibold text-green">{pct(h.discount)} taniej</span> niż zwykle
            </>
          ) : h.discount <= -0.05 ? (
            <>
              Cały wyjazd <span className="font-semibold text-amber">{pct(-h.discount)} drożej</span> niż zwykle — hotele w
              tym terminie są drogie
            </>
          ) : (
            <>Cały wyjazd w typowej cenie</>
          )}
          : zwykle ok. <s className="tabular-nums">{money(h.typicalPerPerson)}</s> na osobę (typowe loty + typowy nocleg w
          tym mieście). Ocena wyjazdu: <span className="font-semibold text-ink-2">{h.score}/100</span>.
        </p>
      )}

      {h?.exact ? (
        <ul className="divide-y divide-line">
          {h.offers.map((o, i) => (
            <li key={o.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5">
              <span className="min-w-0">
                <a
                  href={o.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate font-semibold text-ink hover:text-cyan"
                >
                  {o.name}
                </a>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
                  {o.rating != null && (
                    <span className="inline-flex items-center gap-1 text-ink-2">
                      <Star size={12} className="fill-current" aria-hidden="true" />
                      {o.rating.toLocaleString('pl-PL')}
                      {o.reviews != null && <span className="text-muted">({o.reviews.toLocaleString('pl-PL')} opinii)</span>}
                    </span>
                  )}
                  {typeLabel[o.type] && <span>{typeLabel[o.type]}</span>}
                  <span>najtaniej: {o.provider.replace(/\.com$/, '')}</span>
                  {o.lat != null && (
                    <a href={airportLink(d.destination.code, o)} className="font-semibold text-cyan hover:underline">
                      dojazd z lotniska
                    </a>
                  )}
                </span>
              </span>
              <span className="text-right">
                <span className={`block font-bold tabular-nums ${i === 0 ? 'text-ink' : 'text-ink-2'}`}>{money(o.total)}</span>
                <span className="block text-[13px] text-muted tabular-nums">{money(o.nightly)} / noc</span>
              </span>
            </li>
          ))}
        </ul>
      ) : h ? (
        <p className="px-3 py-2.5 text-[15px] text-ink-2">
          {h.soldOut > 0 && <>Sprawdzone hotele nie mają wolnych pokoi w tym terminie. </>}
          Dobre hotele w tym mieście kosztują zwykle ok.{' '}
          <span className="font-semibold text-ink">{money(h.stayTotal / h.nights)}</span> za noc, czyli ok.{' '}
          <span className="font-semibold text-ink">{money(h.stayTotal)}</span> za ten pobyt. Ceny na dokładnie ten termin{' '}
          {h.soldOut > 0 ? 'mogą być wyraźnie wyższe.' : 'pojawią się po najbliższym skanie.'}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        {links}
        {h?.exact && (
          <span className="text-[13px] text-muted">
            {h.soldOut > 0 &&
              `${h.soldOut} z ${h.soldOut + h.offers.length} sprawdzonych hoteli bez wolnych pokoi — termin jest popularny. `}
            Ceny za pokój, bez opłat miejskich.
          </span>
        )}
      </div>
    </section>
  );
}

/** Czy w „Twój wyjazd” wybrano auto na parkingu (z zapisanych ustawień). */
const tripUsesCar = () => {
  try {
    return Boolean(JSON.parse(localStorage.getItem('lot-hunter:trip') ?? '{}').car);
  } catch {
    return false;
  }
};

const extrasFor = (d: Deal) => (d.cost ? d.cost.bags + d.cost.transfer + d.cost.cityTransfer : 0);
/** „z hotelem, bagażem i dojazdami” — tylko to, co faktycznie jest w koszcie. */
const withLabel = (d: Deal, hotel: boolean) => {
  const parts = [hotel && 'hotelem', d.cost?.bags && 'bagażem', (d.cost?.transfer || d.cost?.cityTransfer) && 'dojazdami'].filter(
    (x): x is string => Boolean(x),
  );
  return `z ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} i ${parts[parts.length - 1]}` : parts[0]}`;
};

/** Kupić czy czekać, dni wolne i urlop, pogoda, pełny koszt. */
function DealFacts({ deal: d }: { deal: Deal }) {
  const advice = priceAdvice(d);
  const c = d.cost;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2 rounded-lg border border-line p-3 text-[14px]">
        <p className="flex items-start gap-2">
          <TrendingDown
            size={15}
            className={`mt-0.5 shrink-0 ${advice.tone === 'good' ? 'text-green' : advice.tone === 'wait' ? 'text-amber' : 'text-muted'}`}
            aria-hidden="true"
          />
          <span className="text-ink-2">
            <span className="font-semibold text-ink">Kupić teraz? </span>
            {advice.text}
          </span>
        </p>
        <PriceForecastLine deal={d} />
        {d.leave && (
          <p className="flex items-start gap-2 text-ink-2">
            <CalendarDays size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              {d.leave.daysAway} dni poza domem, <span className="font-semibold text-ink">{leaveText(d.leave.leave)}</span>
              {d.leave.holidays.length > 0 && <> (w tym: {d.leave.holidays.join(', ')})</>}
              {d.leave.leave > 0 && Number((d.outbound.depTime ?? '').slice(11, 13)) >= 17 && <>; wylot po pracy</>}.
            </span>
          </p>
        )}
        {d.onSite && (
          <p className="flex items-start gap-2 text-ink-2">
            <Clock size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              Na miejscu od {clockDay(d.onSite.arrival)}
              {d.onSite.estimated && <span className="text-muted"> (ok.)</span>} do {clockDay(d.onSite.departure)}:{' '}
              <span className="font-semibold text-ink">{visitDays(d.onSite.days)} zwiedzania</span> ({d.onSite.activeHours} h między
              8:00 a 22:00, po odliczeniu dojazdów z i na lotnisko).
            </span>
          </p>
        )}
        {d.weather && (
          <p className="flex items-start gap-2 text-ink-2">
            <Sun size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              W {MONTHS_LOC[d.weather.month]} zwykle <span className="font-semibold text-ink">{Math.round(d.weather.tmax)}°C</span> w
              dzień, {d.weather.rainDays} dni z deszczem w miesiącu
              {d.weather.sunHours != null && <>, {dec(d.weather.sunHours)} h słońca dziennie</>}.
              {d.weather.dayHours != null && (
                <>
                  {' '}
                  Dzień trwa {dec(d.weather.dayHours)} h{d.weather.sunset && <>, zachód słońca ok. {d.weather.sunset}</>}.
                </>
              )}
            </span>
          </p>
        )}
        {d.weather?.sea != null && (
          <p className="flex items-start gap-2 text-ink-2">
            <Waves size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              Woda w morzu zwykle <span className="font-semibold text-ink">{Math.round(d.weather.sea)}°C</span>
              {d.weather.sea >= 24 ? ' — ciepła, do kąpieli.' : d.weather.sea >= 21 ? ' — do kąpieli.' : d.weather.sea >= 18 ? ' — chłodna.' : ' — zimna, raczej na spacer.'}
            </span>
          </p>
        )}
        {d.local && (
          <p className="flex items-start gap-2 text-ink-2">
            <Coins size={15} className={`mt-0.5 shrink-0 ${cheapThere(d) ? 'text-green' : 'text-muted'}`} aria-hidden="true" />
            <span>
              {d.local.priceLevel != null && (
                <>
                  {Math.abs(d.local.priceLevel - 1) < 0.05 ? (
                    <>Ceny na miejscu podobne jak w Polsce</>
                  ) : (
                    <>
                      Ceny na miejscu ok.{' '}
                      <span className={`font-semibold ${d.local.priceLevel < 1 ? 'text-green' : 'text-ink'}`}>
                        {d.local.priceLevel < 1 ? `${pct(1 - d.local.priceLevel)} niższe` : `${pct(d.local.priceLevel - 1)} wyższe`}
                      </span>{' '}
                      niż w Polsce
                    </>
                  )}
                  <span className="text-muted"> ({d.local.priceSource})</span>.{' '}
                </>
              )}
              {d.local.fx && (
                <>
                  {d.local.fx.unit} {d.local.fx.currency} = {d.local.fx.rate.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł
                  {Math.abs(d.local.fx.change) >= 0.02 ? (
                    <>
                      ; złoty{' '}
                      <span className={`font-semibold ${d.local.fx.change > 0 ? 'text-green' : 'text-amber'}`}>
                        {d.local.fx.change > 0 ? 'mocniejszy' : 'słabszy'} o {pct(Math.abs(d.local.fx.change))}
                      </span>{' '}
                      niż rok temu.
                    </>
                  ) : (
                    <>; złoty tak samo mocny jak rok temu.</>
                  )}
                </>
              )}
            </span>
          </p>
        )}
        {d.cityTransfer && (
          <p className="flex items-start gap-2 text-ink-2">
            <PlaneLanding size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              Z lotniska: {d.cityTransfer.name} do {d.cityTransfer.to}, {d.cityTransfer.minutes} min
              {d.cityTransfer.price != null && (
                <>
                  ,{' '}
                  <span className="font-semibold text-ink">
                    {d.cityTransfer.price === 0
                      ? 'za darmo'
                      : `${d.cityTransfer.mode === 'taxi' ? 'ok. ' : ''}${localPrice(d.cityTransfer.price, d.cityTransfer.currency)}`}
                  </span>
                  {d.cityTransfer.pln != null && d.cityTransfer.currency !== 'PLN' && d.cityTransfer.price > 0 && (
                    <span className="text-muted"> (≈ {money(d.cityTransfer.pln)})</span>
                  )}
                </>
              )}
              .{' '}
              <a
                href={airportLink(d.cityTransfer.airport, d.hotel?.exact ? d.hotel.offers[0] : undefined)}
                className="font-semibold text-cyan hover:underline"
              >
                {d.hotel?.exact ? 'Trasa do hotelu i inne dojazdy' : 'Mapa i inne dojazdy'}
              </a>
            </span>
          </p>
        )}
      </div>

      {c && (
        <div className="rounded-lg border border-line p-3 text-[14px]">
          <p className="mb-1.5 flex items-center gap-2 font-semibold text-ink">
            <Wallet size={15} className="text-muted" aria-hidden="true" /> Koszt na osobę
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-ink-2">
            <dt>Loty</dt>
            <dd className="text-right tabular-nums">{money(c.flights)}</dd>
            {c.bags > 0 && (
              <>
                <dt>Bagaż (ok., wg długości trasy i sezonu)</dt>
                <dd className="text-right tabular-nums">{money(c.bags)}</dd>
              </>
            )}
            {c.transfer > 0 && (
              <>
                <dt>Dojazd na lotnisko i z lotniska{d.cost && tripUsesCar() ? ', z parkingiem' : ''} (ok.)</dt>
                <dd className="text-right tabular-nums">{money(c.transfer)}</dd>
              </>
            )}
            {c.cityTransfer > 0 && (
              <>
                <dt>Z lotniska do miasta i z powrotem (ok.)</dt>
                <dd className="text-right tabular-nums">{money(c.cityTransfer)}</dd>
              </>
            )}
            {c.hotel != null && (
              <>
                <dt>Nocleg{d.hotel?.exact ? '' : ' (ok.)'}</dt>
                <dd className="text-right tabular-nums">{money(c.hotel)}</dd>
              </>
            )}
            {c.spending > 0 && (
              <>
                <dt>Wydatki na miejscu (ok.)</dt>
                <dd className="text-right tabular-nums">{money(c.spending)}</dd>
              </>
            )}
            <dt className="mt-1 border-t border-line pt-1 font-semibold text-ink">Razem</dt>
            <dd className="mt-1 border-t border-line pt-1 text-right font-bold text-ink tabular-nums">{money(c.total)}</dd>
            {c.perDay != null && d.onSite && (
              <>
                <dt className="text-muted">Na dzień zwiedzania</dt>
                <dd className="text-right text-muted tabular-nums">{money(c.perDay)}</dd>
              </>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}

export function DealRow({
  deal,
  open,
  highlighted,
  surprise = false,
  onToggle,
  onHover,
}: {
  deal: Deal;
  open: boolean;
  highlighted: boolean;
  /** Wylosowana przez „Zaskocz mnie” — pokazujemy powody. */
  surprise?: boolean;
  onToggle: () => void;
  onHover: (code: string | null) => void;
}) {
  const [cal, setCal] = useState<RouteCalendar | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const d = deal;
  const backCode = d.returnTo?.code;
  const backFrom = d.returnFrom?.code;

  useEffect(() => {
    if (!open || cal) return;
    fetchRoute(d.origin.code, d.destination.code, backCode, backFrom)
      .then(setCal)
      .catch((e: Error) => setErr(e.message));
  }, [open, cal, d.origin.code, d.destination.code, backCode, backFrom]);

  const domId = dealDomId(d.id);
  const otherAirport = d.returnTo && d.returnTo.code !== d.origin.code;

  return (
    <li
      id={domId}
      className={`relative scroll-mt-16 border-b lg:scroll-mt-[17rem] border-line transition-colors ${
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
            <span className="truncate text-[19px] font-bold leading-tight text-ink">
              {d.destination.city}
              {d.returnFrom && d.returnFrom.city !== d.destination.city && (
                <span className="font-semibold text-ink-2"> → {d.returnFrom.city}</span>
              )}
            </span>
            <span className="text-sm" aria-hidden="true">
              {flagEmoji(d.destination.countryCode)}
              {d.returnFrom && d.returnFrom.countryCode !== d.destination.countryCode && flagEmoji(d.returnFrom.countryCode)}
            </span>
          </span>
          {/* flex-wrap: na wąskim ekranie liczba nocy przechodzi do nowej linii zamiast nachodzić na cenę */}
          <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[15px] text-ink-2">
            <span className="whitespace-nowrap">{dayShort(d.outbound.date)}</span>
            {d.inbound && (
              <>
                <span className="text-muted">do</span>
                <span className="whitespace-nowrap">{dayShort(d.inbound.date)}</span>
                <span className="ml-0.5 whitespace-nowrap text-muted">{nightsLabel(d.nights ?? 0)}</span>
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
          {(d.leave || d.weather || d.onSite) && (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-ink-2">
              {d.onSite && (
                <span
                  className="inline-flex items-center gap-1"
                  title={`Na miejscu ${d.onSite.hours} h, w tym ${d.onSite.activeHours} h między 8:00 a 22:00 (po odliczeniu dojazdów z i na lotnisko)`}
                >
                  <Clock size={13} className="text-muted" aria-hidden="true" />
                  {visitDays(d.onSite.days)} na miejscu
                </span>
              )}
              {d.leave && (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays size={13} className="text-muted" aria-hidden="true" />
                  {d.leave.daysAway} dni, <span className={d.leave.leave === 0 ? 'font-semibold text-ink' : ''}>{leaveText(d.leave.leave)}</span>
                </span>
              )}
              {d.weather && (
                <span className="inline-flex items-center gap-1" title={`Średnio w ${MONTHS_LOC[d.weather.month]}: ${d.weather.tmax}°C w dzień, ${d.weather.rainDays} dni z deszczem w miesiącu`}>
                  {d.weather.rainDays >= 12 ? (
                    <CloudRain size={13} className="text-muted" aria-hidden="true" />
                  ) : (
                    <Sun size={13} className="text-muted" aria-hidden="true" />
                  )}
                  {Math.round(d.weather.tmax)}°C
                </span>
              )}
              {d.weather?.sea != null && d.weather.sea >= 18 && (
                <span className="inline-flex items-center gap-1" title={`Woda w morzu zwykle ${d.weather.sea}°C`}>
                  <Waves size={13} className="text-muted" aria-hidden="true" />
                  {Math.round(d.weather.sea)}°C
                </span>
              )}
              {cheapThere(d) && (
                <span className="inline-flex items-center gap-1 text-green">
                  <Coins size={13} aria-hidden="true" />
                  tanio na miejscu
                </span>
              )}
            </span>
          )}
          {d.hotel && (
            <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-2">
              <BedDouble size={13} className="shrink-0 text-muted" aria-hidden="true" />
              {/* kwota i rabat zawsze widoczne; na wąskim ekranie skraca się tylko opis */}
              <span className="shrink-0 font-semibold tabular-nums text-ink">
                {d.hotel.exact ? '' : 'ok. '}
                {money(d.cost?.total ?? d.hotel.perPerson)}
              </span>
              <span className="min-w-0 truncate">/os. {withLabel(d, true)}</span>
              {d.hotel.discount != null && d.hotel.discount >= 0.05 && (
                <span className="shrink-0 font-semibold text-green tabular-nums">−{pct(d.hotel.discount)}</span>
              )}
            </span>
          )}
          {!d.hotel && d.cost && extrasFor(d) > 0 && (
            <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-2">
              <Wallet size={13} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="shrink-0 font-semibold tabular-nums text-ink">{money(d.cost.total)}</span>
              <span className="min-w-0 truncate">/os. {withLabel(d, false)}</span>
            </span>
          )}
        </span>

        <span className="text-right">
          <span className="block text-[22px] font-extrabold leading-none tracking-tight text-ink tabular-nums">
            {money(d.price)}
          </span>
          <span className="mt-1.5 block text-[13px] text-muted">
            zwykle <s className="tabular-nums">{money(d.typicalPrice)}</s>
          </span>
          {lowestSince(d) != null && (
            <span className="mt-1 block text-[13px] font-semibold text-green" title="Te loty nie były tańsze, odkąd je obserwujemy">
              najniżej od {lowestSince(d)} dni
            </span>
          )}
          {d.priceDrop >= 5 && (
            <span className="mt-1 flex items-center justify-end gap-1 text-[13px] font-semibold text-amber">
              <TrendingDown size={13} aria-hidden="true" />
              {money(d.priceDrop)} mniej
            </span>
          )}
          <ForecastBadge deal={d} />
        </span>
      </button>

      {open && (
        <div id={`${domId}-more`} className="space-y-5 px-4 pb-5 sm:px-5">
          {surprise && (
            <div className="rounded-lg border border-cyan-dim bg-cyan/5 p-3 text-[14px]">
              <p className="mb-1 flex items-center gap-2 font-semibold text-ink">
                <Dices size={15} className="text-cyan" aria-hidden="true" /> Wylosowane dla Ciebie, bo:
              </p>
              <ul className="list-inside list-disc space-y-0.5 text-ink-2 marker:text-cyan">
                {whyThis(d).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-1.5 rounded-lg border border-line bg-bg/60 p-3">
            <LegLine leg={d.outbound} label="Wylot" />
            {d.inbound && <LegLine leg={d.inbound} label="Powrót" />}
            <p className="pt-1 text-[13px] text-muted">
              {tierLabel[d.tier]}: {pct(d.discount)} taniej niż typowa cena tej trasy ({money(d.typicalPrice)})
              {d.distanceKm ? `, ${d.distanceKm.toLocaleString('pl-PL')} km` : ''}.
            </p>
            {d.tripType === 'connect' && (
              <p className="rounded-md border border-amber/40 bg-amber/5 px-2.5 py-2 text-[13px] text-ink-2">
                <span className="font-semibold text-amber">Osobne bilety.</span> Każdy lot kupujesz oddzielnie. Gdy pierwszy się
                spóźni i nie zdążysz na drugi, linia nie przebuksuje Cię za darmo — dlatego liczymy co najmniej 3 h na
                przesiadkę. Bagaż rejestrowany odbierasz i nadajesz ponownie; przy locie z samym bagażem kabinowym jest
                prościej. Przesiadka w strefie Schengen — bez kontroli paszportowej.
              </p>
            )}
            {d.returnFrom && (
              <p className="text-[13px] text-ink-2">
                Objazdówka: przylot do <span className="font-semibold text-ink">{d.destination.city}</span>, powrót z{' '}
                <span className="font-semibold text-ink">{d.returnFrom.city}</span>
                {d.overlandKm ? ` — ${d.overlandKm.toLocaleString('pl-PL')} km między miastami (pociąg, autobus lub auto we własnym zakresie)` : ''}.
              </p>
            )}
          </div>

          <DealFacts deal={d} />
          <DealExtras deal={d} />

          <div className="grid gap-5 sm:grid-cols-2">
            {d.tripType !== 'connect' && <RouteHistory origin={d.origin.code} dest={d.destination.code} />}
            {d.tripType !== 'connect' && <LeadCurve origin={d.origin.code} dest={d.destination.code} outDate={d.outbound.date} />}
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
                    title={`${d.returnFrom?.code ?? d.destination.code} – ${d.returnTo?.code ?? d.origin.code}`}
                    prices={cal.inbound.prices}
                    typical={cal.inbound.typical}
                    selected={d.inbound.date}
                  />
                )}
                {d.inbound && d.nights != null && <RouteMatrix cal={cal} outDate={d.outbound.date} nights={d.nights} />}
              </>
            )}
          </div>

          <HotelSection deal={d} hotel={d.hotel} />

          {d.tripType === 'connect' && (
            <div className="flex flex-wrap items-center gap-2">
              {[...(d.outbound.via?.legs ?? [d.outbound]), ...(d.inbound ? (d.inbound.via?.legs ?? [d.inbound]) : [])].map(
                (l, i) =>
                  l.link && (
                    <a
                      key={`${l.from}-${l.to}-${l.date}`}
                      href={l.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`rounded-lg px-3 py-2 text-[14px] font-bold ${
                        i === 0 ? 'bg-cyan text-bg hover:brightness-110' : 'border border-cyan text-cyan hover:bg-cyan/10'
                      }`}
                    >
                      Bilet {i + 1}: <span className="font-mono">{l.from}</span>→<span className="font-mono">{l.to}</span>{' '}
                      {money(l.price)}
                    </a>
                  ),
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {d.tripType !== 'connect' && d.bookLink && (
              <a
                href={d.bookLink}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-cyan px-4 py-2 text-[15px] font-bold text-bg hover:brightness-110"
              >
                {d.inbound && d.bookLink !== d.outbound.link ? 'Zarezerwuj oba loty' : 'Zarezerwuj wylot'}
              </a>
            )}
            {d.tripType !== 'connect' && d.inbound && d.bookLink === d.outbound.link && d.inbound.link && (
              <a
                href={d.inbound.link}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-cyan px-4 py-2 text-[15px] font-bold text-cyan hover:bg-cyan/10"
              >
                Zarezerwuj powrót
              </a>
            )}
            <ShareButton deal={d} />
            <button
              type="button"
              onClick={() => import('../lib/story').then((m) => m.shareStory(d)).catch(() => {})}
              title="Pionowy obrazek 1080×1920 do Instagrama, Facebooka albo WhatsAppa"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-2 text-[15px] font-semibold text-ink-2 hover:border-cyan hover:text-ink"
            >
              <Smartphone size={15} aria-hidden="true" />
              Obrazek do stories
            </button>
            <span className="text-[13px] text-muted">Cena lotów za osobę, bez bagażu.</span>
          </div>
        </div>
      )}
    </li>
  );
}
