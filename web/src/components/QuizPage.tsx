/**
 * Podstrona „Dokąd polecieć?” (?dokad): kilka pytań (co lubisz, kiedy, na ile, budżet, lot, pogoda) i ranking kierunków.
 * Wszystko z danych, które już mamy: ceny (silnik okazji), pogoda i morze (normy klimatyczne), przewodniki
 * (rodzaje miejsc: plaże, zabytki, przyroda). Bez AI, każdy wynik ma uzasadnienie.
 */
import { useEffect, useMemo, useState } from 'react';
import { Compass } from 'lucide-react';
import { fetchDeals, fetchMeta, type Deal, type Meta } from '../lib/api';
import { DEFAULT_FILTERS, type Filters } from '../lib/query';
import { dayShort, flagEmoji, money, monthLabel, nightsLabel } from '../lib/format';
import { todayPL } from '../../../shared/dates';
import { loadGuides } from '../lib/sights';
import type { CityGuide, SightKind } from '../../../shared/sights/types';
import { SiteHeader } from './SiteHeader';

const FROM_GEN: Record<string, string> = { KTW: 'Katowic', KRK: 'Krakowa', WRO: 'Wrocławia', OSR: 'Ostrawy', RZE: 'Rzeszowa' };

type Like = 'beach' | 'city' | 'nature' | 'any';
type Length = 'weekend' | 'mid' | 'week';
type Weather = 'warm' | 'any';

const chip = (on: boolean) =>
  `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[15px] font-semibold ${
    on ? 'border-cyan-dim bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'
  }`;

function Choice<T extends string | number>({ q, value, options, onChange }: { q: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-semibold text-ink">{q}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, label]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={chip(value === v)}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const nextMonths = (n: number) => {
  const t = todayPL();
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1 + i, 1)).toISOString().slice(0, 7));
};

const KINDS: Record<Exclude<Like, 'any'>, SightKind[]> = {
  beach: ['plaza'],
  city: ['zabytek', 'kosciol', 'zamek', 'muzeum', 'plac', 'dzielnica', 'rynek'],
  nature: ['natura', 'park', 'widok', 'wycieczka'],
};

interface Pick {
  deal: Deal;
  score: number;
  reasons: string[];
}

export default function QuizPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [guides, setGuides] = useState<((code: string) => CityGuide | null) | null>(null);
  const [like, setLike] = useState<Like>('any');
  const [month, setMonth] = useState('');
  const [length, setLength] = useState<Length>('mid');
  const [budget, setBudget] = useState<number>(0);
  const [flight, setFlight] = useState<number>(0);
  const [weather, setWeather] = useState<Weather>('any');
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Dokąd polecieć? Kierunek dopasowany do Ciebie — Lot Hunter';
    fetchMeta().then(setMeta, (e: Error) => setErr(e.message));
    loadGuides().then((m) => setGuides(() => m.guideFor));
  }, []);

  useEffect(() => {
    if (!meta) return;
    let live = true;
    const nights = length === 'weekend' ? [1, 3] : length === 'mid' ? [3, 6] : [6, 10];
    const f: Filters = {
      ...DEFAULT_FILTERS,
      month,
      minNights: nights[0],
      maxNights: nights[1],
      weekendOnly: length === 'weekend',
      maxPrice: budget || null,
      maxFlight: flight || null,
      minTemp: weather === 'warm' ? 20 : null,
      minDiscount: -100,
      sort: 'price',
      perRoute: 1,
      limit: 400,
    };
    setDeals(null);
    fetchDeals(f, undefined)
      .then((r) => live && (setDeals(r.deals), setErr(null)))
      .catch((e: Error) => live && e.name !== 'AbortError' && setErr(e.message));
    return () => {
      live = false;
    };
  }, [meta, month, length, budget, flight, weather]);

  const picks = useMemo<Pick[] | null>(() => {
    if (!deals) return null;
    const prices = deals.map((d) => d.price).sort((a, b) => a - b);
    const out: Pick[] = [];
    const seen = new Set<string>();
    for (const d of deals) {
      if (seen.has(d.destination.code)) continue;
      seen.add(d.destination.code);
      const g = guides?.(d.destination.code) ?? null;
      const reasons: string[] = [];
      let score = 0;
      // cena: 0–40 pkt (najtańszy = 40) i rabat: do 15 pkt
      const rank = prices.findIndex((p) => p >= d.price) / Math.max(1, prices.length - 1);
      score += 40 * (1 - rank);
      if (d.discount >= 0.2) {
        score += Math.min(15, d.discount * 40);
        reasons.push(`${Math.round(d.discount * 100)}% taniej niż zwykle`);
      }
      const w = d.weather;
      if (like !== 'any') {
        const kinds = KINDS[like];
        const n = g ? g.sights.filter((s) => kinds.includes(s.kind)).length : 0;
        if (like === 'beach') {
          const sea = w?.sea ?? null;
          if (sea == null && n === 0) continue; // bez morza i bez plaż — nie pasuje
          score += n * 6 + (sea != null ? Math.max(0, Math.min(25, (sea - 15) * 3)) : 0);
          if (sea != null) reasons.push(`woda ok. ${Math.round(sea)}°C`);
          if (n) reasons.push(n === 1 ? '1 plaża w przewodniku' : `${n} plaże w przewodniku`);
        } else {
          if (n === 0) score -= 10;
          score += Math.min(30, n * 7);
          if (n) reasons.push(like === 'city' ? `${n} zabytków i muzeów w przewodniku` : `${n} miejsc z przyrodą i widokami`);
        }
      } else if (g) {
        score += 5;
      }
      if (w) {
        // pogoda: idealnie 20–27°C i mało deszczu
        const t = w.tmax;
        score += t >= 20 && t <= 28 ? 12 : t >= 15 ? 6 : 0;
        score -= Math.max(0, w.rainDays - 8);
        reasons.push(`zwykle ${Math.round(t)}°C w dzień`);
      }
      if (d.onSite && d.onSite.days >= 2) reasons.push(`${d.onSite.days.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} dnia na zwiedzanie`);
      out.push({ deal: d, score, reasons });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }, [deals, guides, like]);

  return (
    <div className="min-h-dvh">
      <SiteHeader current="quiz" />
      <main className="mx-auto max-w-5xl px-4 pb-14 pt-6 sm:px-6">
        <h1 className="flex items-center gap-2 text-[28px] font-extrabold leading-tight tracking-tight text-ink">
          <Compass size={26} className="text-cyan" aria-hidden="true" />
          Dokąd polecieć?
        </h1>
        <p className="mt-1 max-w-2xl text-[15px] text-ink-2">
          Odpowiedz na kilka pytań — dobierzemy kierunki z lotami z Katowic i Krakowa, sprawdzając ceny, pogodę i to, co jest do zobaczenia na miejscu.
        </p>

        <div className="mt-5 grid gap-4 rounded-xl border border-line bg-panel p-4 md:grid-cols-2">
          <Choice<Like>
            q="Co lubisz najbardziej?"
            value={like}
            onChange={setLike}
            options={[
              ['beach', 'plaża i morze'],
              ['city', 'miasto i zabytki'],
              ['nature', 'przyroda i widoki'],
              ['any', 'wszystko jedno'],
            ]}
          />
          <Choice<string> q="Kiedy?" value={month} onChange={setMonth} options={[['', 'jak najtaniej'], ...nextMonths(5).map((m): [string, string] => [m, monthLabel(m)])]} />
          <Choice<Length>
            q="Na ile?"
            value={length}
            onChange={setLength}
            options={[
              ['weekend', 'weekend'],
              ['mid', '3–6 nocy'],
              ['week', 'tydzień i dłużej'],
            ]}
          />
          <Choice<number>
            q="Loty tam i z powrotem na osobę"
            value={budget}
            onChange={setBudget}
            options={[
              [300, 'do 300 zł'],
              [500, 'do 500 zł'],
              [800, 'do 800 zł'],
              [0, 'bez limitu'],
            ]}
          />
          <Choice<number>
            q="Ile w samolocie?"
            value={flight}
            onChange={setFlight}
            options={[
              [120, 'do 2 h'],
              [180, 'do 3 h'],
              [0, 'obojętnie'],
            ]}
          />
          <Choice<Weather>
            q="Pogoda"
            value={weather}
            onChange={setWeather}
            options={[
              ['warm', 'ma być ciepło (od 20°C)'],
              ['any', 'bez znaczenia'],
            ]}
          />
        </div>

        {err && <p className="mt-5 text-ink-2">Nie udało się wczytać danych: {err}</p>}
        {!picks && !err && <div className="mt-5 h-48 animate-pulse rounded-xl bg-panel" />}
        {picks && picks.length === 0 && (
          <p className="mt-5 text-ink-2">Nic nie pasuje do wszystkich odpowiedzi naraz — poluzuj budżet, czas lotu albo wymaganie ciepła.</p>
        )}
        {picks && picks.length > 0 && (
          <ol className="mt-5 grid gap-3 sm:grid-cols-2">
            {picks.map(({ deal: d, reasons }, i) => (
              <li key={d.id} className="flex flex-col rounded-xl border border-line bg-panel p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[18px] font-bold text-ink">
                    <span className="mr-1.5 font-mono text-[14px] text-muted">{i + 1}.</span>
                    {d.destination.city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>
                  </p>
                  <p className="text-[20px] font-extrabold tabular-nums text-cyan">{money(d.price)}</p>
                </div>
                <p className="text-[14px] text-ink-2">
                  {dayShort(d.outbound.date)}
                  {d.inbound && <> – {dayShort(d.inbound.date)}</>}
                  {d.nights != null && <span className="text-muted"> · {nightsLabel(d.nights)}</span>}
                  <span className="text-muted"> · z {FROM_GEN[d.origin.code] ?? d.origin.city}</span>
                </p>
                {reasons.length > 0 && <p className="mt-1.5 text-[14px] text-ink-2">{reasons.slice(0, 4).join(' · ')}</p>}
                <div className="mt-auto flex flex-wrap gap-x-4 pt-2 text-[14px] font-semibold">
                  <a href={`${import.meta.env.BASE_URL}?okazja=${encodeURIComponent(d.id)}`} className="text-cyan hover:underline">
                    Szczegóły i rezerwacja
                  </a>
                  {guides?.(d.destination.code) && (
                    <a href={`?zobacz=${d.destination.code}`} className="text-cyan hover:underline">
                      Co zobaczyć
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-6 text-[13px] text-muted">
          Ranking: cena względem innych kierunków, rabat, pogoda (normy z wielu lat), temperatura morza i miejsca z naszych przewodników. Ceny lotów
          bez bagażu rejestrowanego; przed zakupem sprawdź je u przewoźnika.
        </p>
      </main>
    </div>
  );
}
