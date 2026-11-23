/**
 * „Lecieć czy jechać?” (?pociag): samolot i pociąg od centrum do centrum dla kierunków z sensownym pociągiem
 * z Krakowa i Katowic — czas (z rozbiciem na etapy), koszt tam i z powrotem, CO₂.
 */
import { useEffect, useMemo, useState } from 'react';
import { Plane, TrainFront } from 'lucide-react';
import { fetchCheapest, fetchMeta, type GeoAirport, type Meta } from '../lib/api';
import { DEFAULT_FILTERS } from '../lib/query';
import { TRAINS, durationLabel, trainLink } from '../../../shared/trains';
import { compareTrip, type Comparison } from '../../../shared/train-vs-flight';
import { cheapestTransit, transferOptions } from '../../../shared/airport-transfers';
import { flightKm } from '../../../shared/eu261';
import { flagEmoji, money } from '../lib/format';
import { Choice, Panel, ToolPage } from './ToolUi';

type Origin = 'KRK' | 'KTW';
type Cheapest = Record<string, { price: number; id: string; out: string } | null>;

const SEG = ['bg-ink-2/60', 'bg-amber/70', 'bg-cyan', 'bg-amber/70', 'bg-ink-2/60'];

function Bar({ minutes, max, segs, color }: { minutes: number; max: number; segs?: number[]; color: string }) {
  return (
    <div className="flex h-3 overflow-hidden rounded-full bg-panel-2" style={{ width: `${Math.max(8, (minutes / max) * 100)}%` }}>
      {segs ? segs.map((m, i) => <div key={i} className={SEG[i]} style={{ width: `${(m / minutes) * 100}%` }} />) : <div className={`h-full w-full ${color}`} />}
    </div>
  );
}

export default function TrainPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [origin, setOrigin] = useState<Origin>('KRK');
  const [best, setBest] = useState<Cheapest | null>(null);

  useEffect(() => {
    fetchMeta().then(setMeta, () => {});
  }, []);

  const places = useMemo(() => {
    if (!meta) return [];
    const all = new Map<string, GeoAirport>();
    for (const a of [...meta.destinations, ...(meta.viaDestinations ?? []), ...meta.origins]) all.set(a.code, a);
    const home = all.get(origin);
    const seen = new Set<string>();
    return Object.entries(TRAINS).flatMap(([code, train]) => {
      const a = all.get(code);
      // WAW i WMI to ta sama stacja — pokazujemy jedno miasto
      // kierunki z lotami z wybranego lotniska; Wiedeń, Praga, Budapeszt są w danych jako dalsze lotniska wylotu (bez `from`)
      const far = meta.origins.some((o) => o.code === code);
      if (!a || !home || seen.has(train.station) || !(far || (a.from ?? []).includes(origin))) return [];
      seen.add(train.station);
      const km = flightKm(home, a);
      return km == null ? [] : [{ code, a, km, train }];
    });
  }, [meta, origin]);

  useEffect(() => {
    if (!places.length) return;
    let live = true;
    setBest(null);
    fetchCheapest(
      places.map((p) => p.code),
      { ...DEFAULT_FILTERS, origins: [origin], mixAirports: false },
      undefined,
    )
      .then((r: Cheapest) => live && setBest(r))
      .catch(() => live && setBest({}));
    return () => {
      live = false;
    };
  }, [places, origin]);

  const rows = useMemo(
    () =>
      places
        .map((p) => {
          const t = cheapestTransit(transferOptions(p.code, p.a, meta?.fx));
          const deal = best?.[p.code] ?? null;
          const cmp = compareTrip({ origin, km: p.km, train: p.train, flightReturn: deal?.price ?? null, transfer: t ? [t.minutes, t.pln != null ? Math.round(t.pln) : null] : null });
          // dalsze lotnisko bez lotu z wybranego miasta — nie ma czego porównywać
          if (best && !deal && !(p.a.from ?? []).includes(origin)) return null;
          return cmp ? { ...p, cmp, deal } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x != null)
        .sort((a, b) => a.cmp.train.minutes - b.cmp.train.minutes),
    [places, best, meta, origin],
  );
  const max = Math.max(1, ...rows.flatMap((r) => [r.cmp.train.minutes, r.cmp.flight.minutes]));

  return (
    <ToolPage
      title="Lecieć czy jechać pociągiem?"
      docTitle="Pociąg czy samolot z Krakowa i Katowic — Wiedeń, Praga, Budapeszt, Gdańsk"
      Icon={TrainFront}
      lead="Porównujemy całą podróż od centrum do centrum: z dojazdem na lotnisko, czekaniem na odlot i dojazdem do miasta. Koszt tam i z powrotem na osobę, z biletem lotniczym z naszych aktualnych cen."
    >
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Choice<Origin>
          q="Skąd"
          value={origin}
          onChange={setOrigin}
          options={[
            ['KRK', 'z Krakowa'],
            ['KTW', 'z Katowic'],
          ]}
        />
        <div className="flex flex-wrap gap-3 self-end text-[13px] text-muted">
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-full bg-ink-2/60" /> dojazdy
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-full bg-amber/70" /> lotnisko
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-full bg-cyan" /> lot
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-full bg-green" /> pociąg
          </span>
        </div>
      </div>

      {!meta && <div className="mt-5 h-48 animate-pulse rounded-xl bg-panel" />}
      <ul className="mt-4 grid gap-3">
        {rows.map(({ code, a, km, train, cmp, deal }) => (
          <li key={code}>
            <Panel>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[19px] font-bold text-ink">
                  {a.city} <span aria-hidden="true">{flagEmoji(a.countryCode)}</span>
                  <span className="ml-2 text-[14px] font-normal text-muted">{km.toLocaleString('pl-PL')} km w linii prostej</span>
                </h2>
                <Verdict cmp={cmp} />
              </div>
              <div className="mt-2 grid gap-2 text-[14px] sm:grid-cols-[110px_1fr_auto] sm:items-center">
                <span className="flex items-center gap-1.5 font-semibold text-ink">
                  <Plane size={15} className="text-cyan" aria-hidden="true" /> samolot
                </span>
                <Bar minutes={cmp.flight.minutes} max={max} segs={cmp.flight.parts.map((p) => p.minutes)} color="" />
                <span className="tabular-nums text-ink-2">
                  <b className="text-ink">{durationLabel(cmp.flight.minutes)}</b> · {cmp.flight.cost != null ? money(cmp.flight.cost) : best ? 'brak lotów w danych' : '…'} ·{' '}
                  {cmp.flight.co2} kg CO₂
                </span>
                <span className="flex items-center gap-1.5 font-semibold text-ink">
                  <TrainFront size={15} className="text-green" aria-hidden="true" /> pociąg
                </span>
                <Bar minutes={cmp.train.minutes} max={max} color="bg-green" />
                <span className="tabular-nums text-ink-2">
                  <b className="text-ink">{durationLabel(cmp.train.minutes)}</b> · od {money(cmp.train.cost!)} · {cmp.train.co2} kg CO₂
                </span>
              </div>
              <p className="mt-2 text-[14px] text-ink-2">{cmp.verdict}</p>
              <p className="mt-1 text-[13px] text-muted">
                Samolot: {cmp.flight.parts.map((p) => `${p.label} ${p.minutes} min${p.pln ? ` (${p.pln} zł)` : ''}`).join(' → ')}.
                {train.note && ` Pociąg: ${train.note}.`}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-x-4 text-[14px] font-semibold">
                {deal && (
                  <a href={`${import.meta.env.BASE_URL}?okazja=${encodeURIComponent(deal.id)}`} className="text-cyan hover:underline">
                    Najtańszy lot: {money(deal.price)} tam i z powrotem
                  </a>
                )}
                <a href={trainLink(origin === 'KRK' ? 'krk' : 'ktw', train.station)} target="_blank" rel="noopener" className="text-cyan hover:underline">
                  Rozkład pociągów
                </a>
              </div>
            </Panel>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-muted">
        Założenia: na lotnisku 90 min przed odlotem (tylko bagaż podręczny), czas lotu z odległości, 15 min na wyjście z samolotu, najtańszy dojazd komunikacją
        publiczną. Pociąg: najszybsze połączenia i ceny „od” przy zakupie z wyprzedzeniem — w praktyce bywa drożej. Lot: najtańszy wyjazd na 2–7 nocy w
        najbliższym półroczu, bez bagażu rejestrowanego. CO₂ samolotu jak w szczegółach okazji, pociągu ok. 35 g na km.
      </p>
    </ToolPage>
  );
}

function Verdict({ cmp }: { cmp: Comparison }) {
  const win = cmp.faster === 'train' || (cmp.faster === 'tie' && cmp.cheaper !== 'flight') ? 'train' : 'flight';
  return (
    <span className={`rounded-md px-2 py-0.5 text-[13px] font-bold ${win === 'train' ? 'bg-green/15 text-green' : 'bg-cyan/15 text-cyan'}`}>
      {win === 'train' ? 'lepiej pociągiem' : cmp.cheaper === 'train' ? 'samolot szybszy, pociąg tańszy' : 'lepiej samolotem'}
    </span>
  );
}
