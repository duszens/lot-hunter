/**
 * Podstrona „Z lotniska do miasta”: jak dojechać z lotniska do centrum albo do wybranego hotelu,
 * ile to trwa i ile kosztuje bilet. Mapa ulic (MapLibre + OpenFreeMap, dane OpenStreetMap) z liniami dojazdu.
 *
 * Adresy: ?lotniska (lista), ?lotnisko=BGY (lotnisko), &hotel=45.69,9.67&hn=Nazwa (trasa do hotelu).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type LngLatLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowLeft,
  Bus,
  BusFront,
  CarTaxiFront,
  ExternalLink,
  Footprints,
  Hotel,
  MapPin,
  Search,
  Ship,
  TrainFront,
  TrainFrontTunnel,
  TramFront,
} from 'lucide-react';
import { fetchCityHotels, fetchMeta, type GeoAirport, type HotelInfo, type Meta } from '../lib/api';
import {
  AIRPORT_FIX,
  TRANSFERS_ASOF,
  hasTransfers,
  kmBetween,
  transferOptions,
  type AirportTransfer,
  type TransferMode,
  type TransferOption,
} from '../../../shared/airport-transfers';
import { PRICE_LEVEL } from '../../../shared/price-levels';
import { flagEmoji, money } from '../lib/format';

const MODE: Record<TransferMode, { label: string; Icon: typeof Bus; dash?: string }> = {
  train: { label: 'pociąg', Icon: TrainFront },
  metro: { label: 'metro', Icon: TrainFrontTunnel },
  tram: { label: 'tramwaj', Icon: TramFront },
  bus: { label: 'autobus', Icon: Bus, dash: '6 6' },
  coach: { label: 'autobus lotniskowy', Icon: BusFront, dash: '6 6' },
  ferry: { label: 'tramwaj wodny', Icon: Ship, dash: '2 6' },
  taxi: { label: 'taksówka', Icon: CarTaxiFront, dash: '1 5' },
};

const localMoney = (v: number, cur: string) =>
  `${v.toLocaleString('pl-PL', { maximumFractionDigits: v < 10 && v % 1 ? 2 : 0 })} ${cur === 'PLN' ? 'zł' : cur}`;

const minutesLabel = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

const gmaps = (from: { lat: number; lon: number }, to: { lat: number; lon: number }, mode: 'transit' | 'driving' | 'walking') =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lon}&destination=${to.lat},${to.lon}&travelmode=${mode}`;

interface Place {
  name: string;
  lat: number;
  lon: number;
}

/** Ostatni odcinek: od przystanku do hotelu (pieszo do 1,5 km, dalej komunikacja miejska lub taksówka). */
function lastMile(o: TransferOption, hotel: Place, countryCode: string) {
  const road = kmBetween(o.lat, o.lon, hotel.lat, hotel.lon) * 1.25;
  if (road <= 1.5) return { walk: true, km: road, minutes: Math.max(2, Math.round((road / 4.5) * 60)), taxiPln: null };
  const level = PRICE_LEVEL[countryCode]?.[0] ?? 1;
  return {
    walk: false,
    km: road,
    minutes: Math.round(10 + (road / 18) * 60),
    taxiPln: Math.round(((15 + 4 * road) * level) / 5) * 5,
  };
}

function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchMeta().then(setMeta, (e: Error) => setError(e.message));
  }, []);
  return { meta, error };
}

const allAirports = (meta: Meta | null): GeoAirport[] => {
  if (!meta) return [];
  const seen = new Map<string, GeoAirport>();
  for (const a of [...meta.destinations, ...(meta.viaDestinations ?? [])]) if (!seen.has(a.code)) seen.set(a.code, a);
  return [...seen.values()].filter((a) => hasTransfers(a.code));
};

export default function AirportPage() {
  const params = new URLSearchParams(location.search);
  const code = params.get('lotnisko')?.toUpperCase() ?? '';
  const { meta, error } = useMeta();
  useEffect(() => {
    document.title = code ? `Z lotniska ${code} do miasta — Lot Hunter` : 'Z lotniska do miasta — Lot Hunter';
  }, [code]);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-[1100] border-b border-line bg-bg/90 backdrop-blur">
        <div className="flex h-14 items-center gap-4 px-4 sm:px-5">
          <a href={import.meta.env.BASE_URL} className="flex shrink-0 items-center gap-2.5 text-ink" aria-label="Lot Hunter, strona główna">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
            <span className="hidden text-[19px] font-extrabold tracking-tight sm:inline">Lot Hunter</span>
          </a>
          <nav className="flex items-center gap-1 text-[15px]" aria-label="Nawigacja">
            <a href={import.meta.env.BASE_URL} className="rounded-lg px-2.5 py-1.5 font-semibold text-ink-2 hover:text-ink">
              Okazje
            </a>
            <a href="?lotniska" className="rounded-lg bg-panel-2 px-2.5 py-1.5 font-semibold text-ink" aria-current="page">
              Z lotniska do miasta
            </a>
          </nav>
        </div>
      </header>
      {error && (
        <p className="m-5 rounded-lg border border-amber/40 bg-amber/10 p-4 text-ink" role="alert">
          Nie udało się wczytać danych: {error}
        </p>
      )}
      {code ? <AirportDetail code={code} meta={meta} /> : <AirportIndex meta={meta} />}
    </div>
  );
}

/* ---------- lista lotnisk ---------- */

function AirportIndex({ meta }: { meta: Meta | null }) {
  const [q, setQ] = useState('');
  const airports = useMemo(() => allAirports(meta), [meta]);
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const list = airports
    .filter((a) => !q || norm(`${a.city} ${a.name} ${a.code} ${a.country}`).includes(norm(q)))
    .sort((a, b) => a.country.localeCompare(b.country, 'pl') || a.city.localeCompare(b.city, 'pl'));
  const byCountry = new Map<string, GeoAirport[]>();
  for (const a of list) byCountry.set(a.country, [...(byCountry.get(a.country) ?? []), a]);

  return (
    <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6">
      <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-ink">Z lotniska do miasta</h1>
      <p className="mt-1 max-w-3xl text-[15px] text-ink-2">
        Czym dojechać z lotniska do centrum albo do hotelu, ile trwa przejazd i ile kosztuje bilet. Ceny w jedną stronę na
        osobę, orientacyjne ({TRANSFERS_ASOF}); w złotych po kursie NBP.
      </p>
      <label className="mt-4 flex max-w-md items-center gap-2 rounded-lg border border-line-2 bg-panel-2 px-3 focus-within:border-cyan">
        <Search size={16} className="text-muted" aria-hidden="true" />
        <span className="sr-only">Szukaj lotniska</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Miasto, kraj albo kod lotniska"
          className="h-10 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
        />
      </label>
      {!meta && <div className="mt-6 h-64 animate-pulse rounded-xl bg-panel" />}
      {meta && !list.length && <p className="mt-6 text-ink-2">Nie znaleziono lotniska „{q}”.</p>}
      <div className="mt-6 columns-1 gap-6 sm:columns-2 lg:columns-3">
        {[...byCountry.entries()].map(([country, aps]) => (
          <section key={country} className="mb-5 break-inside-avoid">
            <h2 className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-muted">
              <span aria-hidden="true">{flagEmoji(aps[0].countryCode)}</span>
              {country}
            </h2>
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {aps.map((a) => {
                const t = transferOptions(a.code, a, meta?.fx);
                const best = cheapest(t);
                return (
                  <li key={a.code}>
                    <a href={`?lotnisko=${a.code}`} className="flex items-baseline justify-between gap-3 px-3 py-2 hover:bg-panel-2">
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">{a.city}</span>{' '}
                        <span className="font-mono text-[12px] text-muted">{a.code}</span>
                        {best && (
                          <span className="block truncate text-[13px] text-ink-2">
                            {MODE[best.mode].label} do {best.to}, {minutesLabel(best.minutes)}
                          </span>
                        )}
                      </span>
                      {best?.price != null && (
                        <span className="shrink-0 text-right text-[14px] font-semibold tabular-nums text-ink">
                          {best.price === 0 ? 'za darmo' : best.pln != null ? `od ${money(best.pln)}` : localMoney(best.price, best.currency)}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

/** Najtańszy dojazd komunikacją (a jeśli jest tylko taksówka — taksówka). */
function cheapest(t: AirportTransfer | null) {
  if (!t) return null;
  const pub = t.options.filter((o) => o.mode !== 'taxi' && o.price != null);
  const key = (o: TransferOption) => o.pln ?? o.price ?? Infinity;
  if (pub.length) return pub.reduce((a, b) => (key(b) < key(a) ? b : a));
  return t.options[0] ?? null;
}

/* ---------- jedno lotnisko ---------- */

function AirportDetail({ code, meta }: { code: string; meta: Meta | null }) {
  const params = new URLSearchParams(location.search);
  const ap = useMemo(() => {
    const a = [...(meta?.destinations ?? []), ...(meta?.viaDestinations ?? []), ...(meta?.origins ?? [])].find((x) => x.code === code);
    if (!a) return null;
    const [lat, lon] = AIRPORT_FIX[code] ?? [a.lat, a.lon];
    return lat != null && lon != null ? { ...a, lat, lon } : null;
  }, [meta, code]);
  const t = useMemo(() => (ap ? transferOptions(code, ap, meta?.fx) : null), [ap, code, meta]);
  const [hotels, setHotels] = useState<HotelInfo[]>([]);
  useEffect(() => {
    fetchCityHotels(code).then(setHotels, () => setHotels([]));
  }, [code]);

  // hotel z adresu (z okazji) albo wybrany na stronie
  const urlHotel = useMemo<Place | null>(() => {
    const [lat, lon] = (params.get('hotel') ?? '').split(',').map(Number);
    return Number.isFinite(lat) && Number.isFinite(lon) && params.get('hotel') ? { name: params.get('hn') || 'Twój hotel', lat, lon } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hotelPlaces = useMemo<Place[]>(() => {
    const list = hotels.map((h) => ({ name: h.name, lat: h.lat!, lon: h.lon! }));
    if (urlHotel && !list.some((h) => h.name === urlHotel.name)) list.unshift(urlHotel);
    return list;
  }, [hotels, urlHotel]);
  const [hotel, setHotel] = useState<Place | null>(urlHotel);
  const [optIdx, setOptIdx] = useState(0);

  const rows = useMemo(() => {
    if (!t || !ap) return [];
    return t.options.map((o) => {
      if (o.mode === 'taxi' && hotel) {
        // taksówka jedzie prosto do hotelu
        const road = kmBetween(ap.lat, ap.lon, hotel.lat, hotel.lon) * 1.3;
        const level = PRICE_LEVEL[ap.countryCode]?.[0] ?? 1;
        const pln = o.estimated ? Math.round(((15 + 4 * road) * level) / 5) * 5 : o.pln;
        return { o, last: null, total: Math.round((10 + (road / 45) * 60) / 5) * 5, totalPln: pln, extraPln: 0 };
      }
      const last = hotel ? lastMile(o, hotel, ap.countryCode) : null;
      // dojazd do innego miasta (np. z Bergamo do Mediolanu) nie prowadzi do hotelu w tym mieście
      if (last && last.km > 20) return null;
      return {
        o,
        last,
        total: o.minutes + (last?.minutes ?? 0),
        totalPln: o.pln,
        extraPln: last && !last.walk ? last.taxiPln : 0,
      };
    }).filter((r) => r != null);
  }, [t, ap, hotel]);
  useEffect(() => setOptIdx(0), [hotel]);
  const fastest = rows.length ? rows.reduce((a, b) => (b.total < a.total ? b : a)) : null;
  const cheapestRow = rows.filter((r) => r.totalPln != null).reduce<(typeof rows)[number] | null>(
    (a, b) => (!a || (b.totalPln ?? Infinity) < (a.totalPln ?? Infinity) ? b : a),
    null,
  );
  const sel = rows[optIdx] ?? rows[0];

  if (!meta) return <div className="m-5 h-96 animate-pulse rounded-xl bg-panel" />;
  if (!ap || !t) {
    return (
      <main className="px-4 py-8 sm:px-6">
        <p className="text-lg font-semibold text-ink">Nie mamy jeszcze dojazdów dla lotniska {code}.</p>
        <a href="?lotniska" className="mt-3 inline-flex items-center gap-1.5 font-semibold text-cyan">
          <ArrowLeft size={16} aria-hidden="true" /> Wszystkie lotniska
        </a>
      </main>
    );
  }
  const dest = hotel ?? t.center;

  return (
    <main className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(26rem,34rem)]">
      <section className="flex flex-col px-4 pb-4 pt-5 sm:px-6 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)]" aria-label="Mapa dojazdu">
        <a href="?lotniska" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-cyan">
          <ArrowLeft size={15} aria-hidden="true" /> Wszystkie lotniska
        </a>
        <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-ink">
          {ap.city} <span className="font-mono text-[18px] font-semibold text-muted">{ap.code}</span>
        </h1>
        <p className="text-[15px] text-ink-2">
          Lotnisko {ap.name} → {hotel ? hotel.name : t.center.name}
        </p>
        <div className="mt-3 h-[min(90vw,26rem)] w-full overflow-hidden rounded-xl border border-line lg:h-auto lg:min-h-0 lg:flex-1">
          <TransferMap
            airport={{ name: ap.name, lat: ap.lat, lon: ap.lon }}
            center={t.center}
            rows={rows}
            selected={optIdx}
            onSelect={setOptIdx}
            hotel={hotel}
            hotels={hotelPlaces}
            onHotel={setHotel}
          />
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted" aria-label="Legenda mapy">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-cyan" aria-hidden="true" /> lotnisko
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded bg-magenta" aria-hidden="true" /> wybrany dojazd
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full border-2 border-ink-2" aria-hidden="true" /> hotel (kliknij, by wybrać)
          </li>
          <li>Linie pokazują kierunek, nie dokładny przebieg trasy.</li>
        </ul>
      </section>

      <section className="border-t border-line bg-panel lg:border-l lg:border-t-0" aria-labelledby="opts-title">
        <div className="border-b border-line px-4 py-4 sm:px-5">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted">
            <Hotel size={13} aria-hidden="true" /> Dokąd jedziesz
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHotel(null)}
              aria-pressed={!hotel}
              className={`rounded-lg border px-2.5 py-1.5 text-[14px] font-semibold ${!hotel ? 'border-cyan bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'}`}
            >
              {t.center.name}
            </button>
            {hotelPlaces.map((h) => (
              <button
                key={h.name}
                type="button"
                onClick={() => setHotel(h)}
                aria-pressed={hotel?.name === h.name}
                className={`max-w-full truncate rounded-lg border px-2.5 py-1.5 text-[14px] font-semibold ${hotel?.name === h.name ? 'border-cyan bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'}`}
              >
                {h.name}
              </button>
            ))}
          </div>
          {hotel && (
            <p className="mt-2 text-[13px] text-muted">
              Hotel {kmBetween(t.center.lat, t.center.lon, hotel.lat, hotel.lon).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km od
              centrum ({t.center.name}).
            </p>
          )}
        </div>

        <h2 id="opts-title" className="border-b border-line px-4 py-3 text-[17px] font-bold text-ink sm:px-5">
          Jak dojechać {hotel ? 'do hotelu' : 'do centrum'}
        </h2>
        <ul className="divide-y divide-line">
          {rows.map((r, i) => {
            const { o, last } = r;
            const { Icon, label } = MODE[o.mode];
            const on = i === optIdx;
            return (
              <li key={`${o.name}-${o.to}`}>
                <button
                  type="button"
                  onClick={() => setOptIdx(i)}
                  aria-pressed={on}
                  className={`grid w-full grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-4 py-3 text-left sm:px-5 ${on ? 'bg-panel-2' : 'hover:bg-panel-2/60'}`}
                >
                  <span className={`mt-0.5 grid size-8 place-items-center rounded-lg border ${on ? 'border-magenta text-magenta' : 'border-line-2 text-ink-2'}`}>
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{o.name}</span>
                    <span className="block text-[14px] text-ink-2">
                      {label}
                      {o.mode !== 'taxi' || !hotel ? <> do {o.to}</> : <> prosto do hotelu</>}, {minutesLabel(o.mode === 'taxi' && hotel ? r.total : o.minutes)}
                    </span>
                    {last && (
                      <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
                        {last.walk ? <Footprints size={13} aria-hidden="true" /> : <MapPin size={13} aria-hidden="true" />}
                        {last.walk
                          ? `potem ${minutesLabel(last.minutes)} pieszo do hotelu`
                          : `potem ${last.km.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km do hotelu: komunikacja miejska ok. ${minutesLabel(last.minutes)} albo taksówka ok. ${money(last.taxiPln ?? 0)}`}
                      </span>
                    )}
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {r === fastest && rows.length > 1 && (
                        <span className="rounded bg-cyan/15 px-1.5 text-[12px] font-semibold text-cyan">najszybciej</span>
                      )}
                      {r === cheapestRow && rows.length > 1 && (
                        <span className="rounded bg-green/15 px-1.5 text-[12px] font-semibold text-green">najtaniej</span>
                      )}
                      <span className="text-[12px] text-muted">razem ok. {minutesLabel(r.total)}</span>
                    </span>
                  </span>
                  <span className="text-right">
                    {o.mode === 'taxi' && hotel && o.estimated ? (
                      <span className="block font-bold tabular-nums text-ink">ok. {money(r.totalPln ?? 0)}</span>
                    ) : o.price == null ? (
                      <span className="block text-[13px] text-muted">cena u przewoźnika</span>
                    ) : o.price === 0 ? (
                      <span className="block font-bold text-green">za darmo</span>
                    ) : (
                      <>
                        <span className="block font-bold tabular-nums text-ink">
                          {o.estimated ? 'ok. ' : ''}
                          {o.currency === 'PLN' ? money(o.price) : localMoney(o.price, o.currency)}
                        </span>
                        {o.pln != null && o.currency !== 'PLN' && (
                          <span className="block text-[13px] text-muted tabular-nums">≈ {money(o.pln)}</span>
                        )}
                      </>
                    )}
                    <span className="block text-[12px] text-muted">{o.mode === 'taxi' ? 'za kurs' : 'za osobę'}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {sel && (
          <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-5">
            <a
              href={gmaps(ap, dest, sel.o.mode === 'taxi' ? 'driving' : 'transit')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan px-3 py-2 text-[15px] font-bold text-bg hover:brightness-110"
            >
              Trasa w Google Maps <ExternalLink size={14} aria-hidden="true" />
            </a>
            {hotel && sel.last && (
              <a
                href={gmaps(sel.o, hotel, sel.last.walk ? 'walking' : 'transit')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan px-3 py-2 text-[15px] font-bold text-cyan hover:bg-cyan/10"
              >
                Z przystanku do hotelu <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        <p className="px-4 py-5 text-[13px] leading-relaxed text-muted sm:px-5">
          Ceny biletów w jedną stronę, orientacyjne ({TRANSFERS_ASOF}) — przewoźnicy je zmieniają, sprawdź przed podróżą.
          Taksówka bez stałej stawki to szacunek z odległości i poziomu cen w kraju. Czas przejazdu bez czekania na odjazd.
          Mapa: OpenFreeMap, © OpenStreetMap.
        </p>
      </section>
    </main>
  );
}

/* ---------- mapa ---------- */

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RAIL = new Set<TransferMode>(['train', 'metro', 'tram']);
type Row = { o: TransferOption; last: ReturnType<typeof lastMile> | null };

function TransferMap({
  airport,
  center,
  rows,
  selected,
  onSelect,
  hotel,
  hotels,
  onHotel,
}: {
  airport: Place;
  center: Place;
  rows: Row[];
  selected: number;
  onSelect: (i: number) => void;
  hotel: Place | null;
  hotels: Place[];
  onHotel: (h: Place) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const fitted = useRef('');
  const labels = useRef<maplibregl.Marker[]>([]);
  // aktualne funkcje dla zdarzeń mapy (rejestrowanych raz)
  const handlers = useRef({ onSelect, onHotel, hotels });
  handlers.current = { onSelect, onHotel, hotels };

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: [airport.lon, airport.lat],
      zoom: 10,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // atrybucja zwinięta do ikonki „i” (rozwinięta zasłaniała mapę na telefonie)
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    m.once('idle', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    m.on('load', () => {
      const [magenta, muted, cyan, ink, panel] = [css('--magenta'), css('--muted'), css('--cyan'), css('--ink'), css('--panel')];
      const empty = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
      m.addSource('routes', { type: 'geojson', data: empty });
      m.addSource('points', { type: 'geojson', data: empty });
      m.addLayer({
        id: 'route-rail',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], false], ['==', ['get', 'rail'], true]],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': muted, 'line-width': 2.5, 'line-opacity': 0.85 },
      });
      m.addLayer({
        id: 'route-road',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], false], ['==', ['get', 'rail'], false]],
        paint: { 'line-color': muted, 'line-width': 2.5, 'line-opacity': 0.85, 'line-dasharray': [2, 2] },
      });
      m.addLayer({
        id: 'route-last',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'last'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': magenta, 'line-width': 3, 'line-dasharray': [0.5, 2] },
      });
      m.addLayer({
        id: 'route-sel',
        type: 'line',
        source: 'routes',
        filter: ['all', ['==', ['get', 'sel'], true], ['!=', ['get', 'kind'], 'last']],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': magenta, 'line-width': 4.5 },
      });
      // szerokie, niewidoczne linie — łatwiej kliknąć
      m.addLayer({
        id: 'route-hit',
        type: 'line',
        source: 'routes',
        filter: ['!=', ['get', 'kind'], 'last'],
        paint: { 'line-color': '#000', 'line-width': 14, 'line-opacity': 0 },
      });
      m.addLayer({
        id: 'points',
        type: 'circle',
        source: 'points',
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'airport', 8, 'hotel-sel', 8, 'hotel', 6, 'stop-sel', 6, 'center', 5, 4],
          'circle-color': ['match', ['get', 'kind'], 'airport', cyan, 'center', ink, panel],
          'circle-stroke-color': ['match', ['get', 'kind'], 'airport', cyan, 'hotel-sel', magenta, 'stop-sel', magenta, 'hotel', ink, 'center', ink, muted],
          'circle-stroke-width': 2.5,
        },
      });
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'lh-tip', offset: 10 });
      for (const layer of ['points', 'route-hit']) {
        m.on('mousemove', layer, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          m.getCanvas().style.cursor = f.properties.kind === 'hotel' || f.properties.kind === 'hotel-sel' || layer === 'route-hit' ? 'pointer' : '';
          tip.setLngLat(e.lngLat).setText(String(f.properties.name)).addTo(m);
        });
        m.on('mouseleave', layer, () => {
          m.getCanvas().style.cursor = '';
          tip.remove();
        });
      }
      m.on('click', 'route-hit', (e) => {
        const i = e.features?.[0]?.properties.i;
        if (i != null) handlers.current.onSelect(Number(i));
      });
      m.on('click', 'points', (e) => {
        const f = e.features?.[0];
        if (!f || !String(f.properties.kind).startsWith('hotel')) return;
        const h = handlers.current.hotels.find((x) => x.name === f.properties.name);
        if (h) handlers.current.onHotel(h);
      });
      setReady(true);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // mapa tworzona raz na lotnisko
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [airport.name]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const pt = (p: { lat: number; lon: number }): [number, number] => [p.lon, p.lat];
    const features: GeoJSON.Feature[] = [];
    const points: GeoJSON.Feature[] = [];
    const bounds = new maplibregl.LngLatBounds(pt(airport), pt(airport));
    const target = hotel ?? center;
    bounds.extend(pt(target));
    // widok: lotnisko, cel, wybrany dojazd i przystanki blisko celu (dalekie miasta, np. Mediolan z Bergamo — tylko gdy wybrane)
    const near = (p: { lat: number; lon: number }) => kmBetween(p.lat, p.lon, target.lat, target.lon) < 20;
    rows.forEach((r, i) => {
      const sel = i === selected;
      const end = r.o.mode === 'taxi' && hotel ? hotel : r.o;
      features.push({
        type: 'Feature',
        properties: { i, sel, rail: RAIL.has(r.o.mode), kind: 'route', name: `${r.o.name} → ${r.o.to}` },
        geometry: { type: 'LineString', coordinates: [pt(airport), pt(end)] },
      });
      if (sel || near(end)) bounds.extend(pt(end));
      if (r.o.mode !== 'taxi') {
        points.push({ type: 'Feature', properties: { kind: sel ? 'stop-sel' : 'stop', name: r.o.to }, geometry: { type: 'Point', coordinates: pt(r.o) } });
      }
      if (sel && hotel && r.last) {
        features.push({
          type: 'Feature',
          properties: { i, sel: true, rail: false, kind: 'last', name: 'do hotelu' },
          geometry: { type: 'LineString', coordinates: [pt(r.o), pt(hotel)] },
        });
      }
    });
    points.push({ type: 'Feature', properties: { kind: 'center', name: center.name }, geometry: { type: 'Point', coordinates: pt(center) } });
    for (const h of hotels) {
      points.push({
        type: 'Feature',
        properties: { kind: hotel?.name === h.name ? 'hotel-sel' : 'hotel', name: h.name },
        geometry: { type: 'Point', coordinates: pt(h) },
      });
      if (near(h)) bounds.extend(pt(h));
    }
    points.push({ type: 'Feature', properties: { kind: 'airport', name: airport.name }, geometry: { type: 'Point', coordinates: pt(airport) } });
    (m.getSource('routes') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    (m.getSource('points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: points });

    // stałe podpisy: lotnisko i wybrany hotel
    labels.current.forEach((x) => x.remove());
    const label = (text: string, at: Place, cls: string) => {
      const div = document.createElement('div');
      div.className = `lh-label ${cls}`;
      div.textContent = text;
      return new maplibregl.Marker({ element: div, anchor: 'bottom', offset: [0, -12] }).setLngLat(pt(at) as LngLatLike).addTo(m);
    };
    labels.current = [label(`✈ ${airport.name}`, airport, 'lh-label-airport'), ...(hotel ? [label(hotel.name, hotel, 'lh-label-hotel')] : [])];

    // widok dopasowany tylko przy zmianie celu (nie przy każdym wyborze opcji)
    const key = `${airport.name}|${hotel?.name ?? ''}|${hotels.length}|${selected}`;
    if (fitted.current !== key) {
      const first = fitted.current === '';
      fitted.current = key;
      m.fitBounds(bounds, { padding: { top: 60, bottom: 40, left: 110, right: 110 }, maxZoom: 15, duration: first ? 0 : 600 });
    }
  }, [ready, airport, center, rows, selected, hotel, hotels]);

  return <div ref={el} className="lh-map size-full" role="region" aria-label="Mapa dojazdu z lotniska" />;
}
