/**
 * Dodatki w szczegółach okazji: prognoza pogody (do 14 dni przed wylotem), święta w kraju docelowym,
 * dokumenty i praktyczne informacje, emisja CO₂, co warto zobaczyć, eksport do kalendarza i przejście do planera.
 */
import { useEffect, useState } from 'react';
import { CalendarPlus, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, BaggageClaim, IdCard, Landmark, Leaf, PartyPopper, Route, Scale, Shirt, Sun, Ticket, TrainFront } from 'lucide-react';
import { fetchMeta, type Deal } from '../lib/api';
import { dayShort } from '../lib/format';
import { fetchDestHolidays, fetchForecast, forecastAvailable, weatherLabel, type DestHoliday, type ForecastDay } from '../lib/live';
import { buildIcs, dealEvents, downloadIcs } from '../lib/ics';
import { newPlan, tripCo2, upsertPlan } from '../lib/plans';
import { loadGuides } from '../lib/sights';
import { COUNTRY_INFO, carKmEquivalent, mszUrl } from '../../../shared/travel-info';
import { practicalLines } from '../../../shared/country-tips';
import { durationLabel, trainFor, trainLink } from '../../../shared/trains';
import { eventsFor } from '../../../shared/events';
import { useTrip } from '../lib/trip';
import { WatchButton } from './WatchBar';
import { CompareButton } from './Compare';

const ICON = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };

export function DealExtras({ deal: d }: { deal: Deal }) {
  const [pos, setPos] = useState<{ lat: number | null; lon: number | null }>({ lat: null, lon: null });
  const [forecast, setForecast] = useState<ForecastDay[]>([]);
  const [holidays, setHolidays] = useState<DestHoliday[]>([]);
  const [sights, setSights] = useState<string[] | null>(null);
  const { prefs } = useTrip(undefined);
  const start = (d.onSite?.arrival ?? d.outbound.date).slice(0, 10);
  const end = (d.inbound?.date ?? start).slice(0, 10);
  const cc = d.destination.countryCode;
  const info = COUNTRY_INFO[cc];
  const co2 = tripCo2(d);
  const train = trainFor(d.destination.code);
  const events = eventsFor(d.destination.code, start, end);

  useEffect(() => {
    fetchMeta().then((m) => {
      const a = [...m.destinations, ...(m.viaDestinations ?? [])].find((x) => x.code === d.destination.code);
      if (a) setPos({ lat: a.lat, lon: a.lon });
    }, () => {});
  }, [d.destination.code]);
  const { lat, lon } = pos;

  useEffect(() => {
    fetchDestHolidays(cc, start, end).then(setHolidays, () => setHolidays([]));
    if (lat != null && lon != null && forecastAvailable(start)) fetchForecast(lat, lon, start, end).then(setForecast, () => setForecast([]));
    loadGuides().then((m) => setSights(m.guideFor(d.destination.code)?.sights.slice(0, 4).map((s) => s.name) ?? []));
  }, [cc, start, end, lat, lon, d.destination.code]);

  const plan = () => {
    const p = newPlan(d, prefs.people, prefs.bag);
    upsertPlan(p);
    location.href = `?planer=${p.id}`;
  };

  return (
    <div className="space-y-3">
      {events.length > 0 && (
        <div className="rounded-lg border border-cyan-dim bg-cyan/5 p-3 text-[14px] text-ink-2">
          <p className="flex items-center gap-1.5 font-semibold text-cyan">
            <Ticket size={15} aria-hidden="true" /> W czasie pobytu
          </p>
          <ul className="mt-1 space-y-1">
            {events.map((e) => (
              <li key={e.name}>
                <span className="font-semibold text-ink">{e.name}</span>{' '}
                <span className="text-muted">
                  (zwykle {e.start.slice(8)}.{e.start.slice(5, 7)}
                  {e.end !== e.start && <>–{e.end.slice(8)}.{e.end.slice(5, 7)}</>})
                </span>{' '}
                — {e.text}
                {e.crowds && <span className="text-amber"> Tłumy i droższe noclegi.</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(forecast.length > 0 || holidays.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {forecast.length > 0 && (
            <div className="rounded-lg border border-line p-3 text-[14px] sm:col-span-2">
              <p className="mb-2 font-semibold text-ink">Prognoza pogody — {d.destination.city}</p>
              <ol className="flex gap-1.5 overflow-x-auto pb-1">
                {forecast.map((f) => {
                  const w = weatherLabel(f.code);
                  const I = ICON[w.icon];
                  return (
                    <li key={f.date} className="flex min-w-[4.2rem] flex-col items-center rounded-md bg-bg/60 px-2 py-1.5 text-center" title={w.text}>
                      <span className="text-[12px] text-muted">{dayShort(f.date).replace(/ \d+ .*/, '')} {Number(f.date.slice(8))}</span>
                      <I size={18} className={w.icon === 'sun' || w.icon === 'partly' ? 'my-1 text-amber' : 'my-1 text-ink-2'} aria-hidden="true" />
                      <span className="font-mono text-[13px] tabular-nums text-ink">
                        {f.tmax}° <span className="text-muted">{f.tmin}°</span>
                      </span>
                      {f.rain != null && f.rain >= 30 && <span className="text-[11px] text-cyan">{f.rain}%</span>}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-1 text-[12px] text-muted">Open-Meteo. Prognoza na więcej niż kilka dni jest orientacyjna.</p>
            </div>
          )}
          {holidays.length > 0 && (
            <div className="rounded-lg border border-amber/40 bg-amber/5 p-3 text-[14px] text-ink-2 sm:col-span-2">
              <p className="flex items-center gap-1.5 font-semibold text-amber">
                <PartyPopper size={15} aria-hidden="true" /> Święto w czasie pobytu
              </p>
              <ul className="mt-1">
                {holidays.map((h) => (
                  <li key={h.date + h.name}>
                    {dayShort(h.date)}: {h.name}
                    {h.name !== h.local && <span className="text-muted"> ({h.local})</span>}
                    {h.regional && <span className="text-muted"> — w części kraju</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[12px] text-muted">Sklepy, urzędy i część muzeów mogą być zamknięte, za to bywają festyny i pochody.</p>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 rounded-lg border border-line p-3 text-[14px] text-ink-2">
          {info && (
            <p className="flex items-start gap-2">
              <IdCard size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <span>
                <span className="font-semibold text-ink">{info.doc === 'id' ? 'Wystarczy dowód osobisty' : 'Potrzebny paszport'}</span>
                {info.docNote && <> + {info.docNote}</>}
                {info.adapter && <>; gniazdka typu {info.plugs} — przejściówka</>}
                {!info.roaming && <>; roaming poza UE</>}
                {info.left && <>; ruch lewostronny</>}.{' '}
                <a href={mszUrl(cc)} target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan hover:underline">
                  MSZ
                </a>
              </span>
            </p>
          )}
          {practicalLines(cc).length > 0 && (
            <details className="group pl-[23px]">
              <summary className="cursor-pointer font-semibold text-cyan hover:underline">Na miejscu: napiwki, woda, płatności{info && !info.roaming ? ', roaming' : ''}</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {practicalLines(cc).map((l) => (
                  <li key={l.kind}>{l.text}</li>
                ))}
              </ul>
            </details>
          )}
          {train && (
            <p className="flex items-start gap-2">
              <TrainFront size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <span>
                Albo pociągiem:{' '}
                {(['krk', 'ktw'] as const)
                  .filter((k) => train[k])
                  .map((k, i) => (
                    <span key={k}>
                      {i > 0 && '; '}z {k === 'krk' ? 'Krakowa' : 'Katowic'} ok. {durationLabel(train[k]![0])}, od ok. {train[k]![1]} zł{' '}
                      <a href={trainLink(k, train.station)} target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan hover:underline">
                        trasa
                      </a>
                    </span>
                  ))}
                {train.note && <span className="text-muted"> ({train.note})</span>}. Orientacyjnie, w jedną stronę.{' '}
                <a href="?pociag" className="font-semibold text-cyan hover:underline">
                  Porównaj od centrum do centrum
                </a>
              </span>
            </p>
          )}
          {co2 && (
            <p className="flex items-start gap-2">
              <Leaf size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <span>
                Ok. {co2} kg CO₂ na osobę{d.inbound ? ' w obie strony' : ''} — jak ok. {carKmEquivalent(co2).toLocaleString('pl-PL')} km autem.
              </span>
            </p>
          )}
        </div>
        {sights && sights.length > 0 && (
          <a href={`?zobacz=${d.destination.code}`} className="block rounded-lg border border-line p-3 text-[14px] hover:border-cyan">
            <span className="flex items-center gap-2 font-semibold text-ink">
              <Landmark size={15} className="text-muted" aria-hidden="true" /> Co warto zobaczyć: {d.destination.city}
            </span>
            <span className="mt-1 block text-ink-2">{sights.join(' · ')}</span>
            <span className="mt-1 block font-semibold text-cyan">Przewodnik →</span>
          </a>
        )}
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-semibold">
        <a href={`?pakowanie=${d.destination.code}&m=${Number(start.slice(5, 7))}&n=${d.nights ?? 1}&bag=${prefs.bag === 'checked' ? 'checked' : prefs.bag === 'cabin' ? 'cabin' : 'none'}`} className="inline-flex items-center gap-1.5 text-cyan hover:underline">
          <Shirt size={15} aria-hidden="true" /> Co spakować?
        </a>
        <a href="?bagaz" className="inline-flex items-center gap-1.5 text-cyan hover:underline">
          <BaggageClaim size={15} aria-hidden="true" /> Czy torba się zmieści?
        </a>
        <a href={`?odszkodowanie=${d.origin.code}-${d.destination.code}`} className="inline-flex items-center gap-1.5 text-cyan hover:underline">
          <Scale size={15} aria-hidden="true" /> Lot opóźniony? Odszkodowanie
        </a>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {d.inbound && (
          <button type="button" onClick={plan} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan px-3 py-2 text-[14px] font-bold text-cyan hover:bg-cyan/10">
            <Route size={15} aria-hidden="true" /> Zaplanuj ten wyjazd
          </button>
        )}
        <WatchButton d={d.destination} />
        <CompareButton deal={d} />
        <button
          type="button"
          onClick={() => downloadIcs(buildIcs(dealEvents(d), `Wyjazd: ${d.destination.city}`), `lot-hunter-${d.destination.code.toLowerCase()}-${d.outbound.date}.ics`)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line-2 px-3 py-2 text-[14px] font-semibold text-ink-2 hover:border-cyan hover:text-ink"
        >
          <CalendarPlus size={15} aria-hidden="true" /> Do kalendarza
        </button>
      </div>
    </div>
  );
}
