/**
 * Gotowe city breaki: weekendowe wyjazdy (2–3 noce) do miast z przewodnikiem, z aktualną ceną lotów i hotelu
 * oraz szkicem planu dnia po dniu. „Zaplanuj” zakłada plan w planerze (z automatycznym planem zwiedzania).
 */
import { useEffect, useState } from 'react';
import { BedDouble, Route } from 'lucide-react';
import { fetchDeals, type Deal, type Filters } from '../lib/api';
import { GUIDE_TITLES, imgAt, loadGuides, loadWiki } from '../lib/sights';
import { dayShort, flagEmoji, money, nightsLabel } from '../lib/format';
import { newPlan, upsertPlan } from '../lib/plans';
import { useTrip } from '../lib/trip';
import type { CityGuide } from '../../../shared/sights/index';

const FILTERS: Filters = {
  origins: ['KTW', 'KRK'],
  tripType: 'return',
  minNights: 2,
  maxNights: 3,
  month: '',
  period: '',
  countries: [],
  dest: '',
  maxPrice: null,
  weekendOnly: true,
  mixAirports: true,
  minDiscount: -100,
  maxLeave: null,
  minTemp: null,
  minSea: null,
  minDaylight: null,
  budget: null,
  sort: 'package',
  perRoute: 2,
  limit: 300,
};

/** Atrakcje po dniach: dzień przylotu i wylotu krótsze (ok. 3 h), pełne dni ok. 7 h. */
function dayPlan(g: CityGuide, nights: number): string[][] {
  const days = nights + 1;
  const budget = Array.from({ length: days }, (_, i) => (i === 0 || i === days - 1 ? 3 : 7));
  const out: string[][] = budget.map(() => []);
  let di = 0;
  let used = 0;
  for (const s of g.sights.filter((x) => x.kind !== 'wycieczka')) {
    // długa atrakcja w pustym dniu i tak się w nim mieści (np. wycieczka do zamków)
    while (di < days && used + s.hours > budget[di] + 0.5 && out[di].length) {
      di++;
      used = 0;
    }
    if (di >= days) break;
    out[di].push(s.name);
    used += s.hours;
  }
  return out;
}

type Item = { d: Deal; g: CityGuide; img?: string; plan: string[][] };

export function CityBreaks() {
  const { prefs, settings } = useTrip(undefined);
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([fetchDeals(FILTERS, settings), loadGuides(), loadWiki()])
      .then(([r, guides, wiki]) => {
        const seen = new Set<string>();
        const out: Item[] = [];
        // najtańsze z hotelem na osobę; jedno miasto raz
        const deals = r.deals.filter((d) => d.hotel).sort((a, b) => a.hotel!.perPerson - b.hotel!.perPerson);
        for (const d of deals) {
          const g = guides.guideFor(d.destination.code);
          if (!g || seen.has(g.code)) continue;
          seen.add(g.code);
          out.push({ d, g, img: imgAt(wiki.wikiInfo(g.code)?.img, 500), plan: dayPlan(g, d.nights ?? 2) });
          if (out.length >= 9) break;
        }
        if (live) setItems(out);
      })
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
    // ceny z ustawieniami „Twój wyjazd” przy pierwszym wczytaniu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (items && !items.length) return null;
  return (
    <section className="mt-6" aria-labelledby="cb-title">
      <h2 id="cb-title" className="text-[20px] font-extrabold text-ink">
        Gotowe city breaki na weekend
      </h2>
      <p className="mt-0.5 text-[14px] text-ink-2">
        Najtańsze weekendy z hotelem (2–3 noce) do miast z przewodnikiem, z planem zwiedzania. Ceny na osobę: loty i połowa pokoju
        2-osobowego.
      </p>
      {!items ? (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="h-64 animate-pulse rounded-xl bg-panel" />
          ))}
        </ul>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ d, g, img, plan }) => (
            <li key={g.code} className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel">
              <a href={`?zobacz=${d.destination.code}`} className="relative block h-28 bg-panel-2">
                {img && <img src={img} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover opacity-75" />}
                <span className="absolute inset-0 bg-gradient-to-t from-panel to-transparent" aria-hidden="true" />
                <span className="absolute bottom-2 left-3 text-[19px] font-extrabold text-ink">
                  {GUIDE_TITLES[g.code] ?? d.destination.city} <span aria-hidden="true">{flagEmoji(d.destination.countryCode)}</span>
                </span>
              </a>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <p className="flex items-baseline justify-between gap-2 text-[14px] text-ink-2">
                  <span>
                    {dayShort(d.outbound.date)} – {dayShort(d.inbound!.date)}, {nightsLabel(d.nights ?? 0)}, z {d.origin.code}
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap font-bold text-ink">
                    <BedDouble size={14} className="text-muted" aria-hidden="true" />
                    {d.hotel!.exact ? '' : 'ok. '}
                    {money(d.hotel!.perPerson)}
                  </span>
                </p>
                <ol className="space-y-0.5 text-[13px] text-ink-2">
                  {plan.map((day, i) =>
                    day.length ? (
                      <li key={i}>
                        <span className="font-semibold text-ink">Dzień {i + 1}:</span> {day.join(', ')}
                      </li>
                    ) : null,
                  )}
                </ol>
                <p className="mt-auto flex items-center justify-between gap-2 pt-1 text-[13px] text-muted">
                  <span>loty {money(d.price)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const p = newPlan(d, prefs.people, prefs.bag);
                      upsertPlan(p);
                      location.href = `?planer=${p.id}`;
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan px-2.5 py-1 font-semibold text-cyan hover:bg-cyan/10"
                  >
                    <Route size={14} aria-hidden="true" /> Zaplanuj
                  </button>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
