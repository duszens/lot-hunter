/**
 * Rekordy cen (?rekordy): trasy najtańsze od początku naszych pomiarów (ostatnie 7 dni), największe spadki w tydzień
 * i najniższe ceny w całej historii. Dane: data/history.json (najtańszy lot w jedną stronę na trasie każdego dnia).
 */
import { useEffect, useMemo, useState } from 'react';
import { Rss, TrendingDown, Trophy } from 'lucide-react';
import { fetchMeta, type GeoAirport, type Meta } from '../lib/api';
import { allTimeLows, historyDays, recentRecords, weekDrops } from '../../../shared/records';
import { dayShort, flagEmoji, money } from '../lib/format';
import { useHistoryFile } from './RouteHistory';
import { Panel, ToolPage } from './ToolUi';

const HOMES = ['KTW', 'KRK'];
const FROM: Record<string, string> = { KTW: 'z Katowic', KRK: 'z Krakowa' };

function Spark({ values }: { values: (number | null)[] }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p[1]));
  const max = Math.max(...pts.map((p) => p[1]));
  const n = values.length - 1 || 1;
  const x = (i: number) => (i / n) * 116 + 2;
  const y = (v: number) => 30 - ((v - min) / (max - min || 1)) * 26;
  const last = pts[pts.length - 1];
  return (
    <svg width="120" height="34" viewBox="0 0 120 34" aria-hidden="true" className="shrink-0">
      <polyline points={pts.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="var(--cyan)" strokeWidth={1.5} />
      <circle cx={x(last[0])} cy={y(last[1])} r={3} fill="var(--green)" />
    </svg>
  );
}

export default function RecordsPage() {
  const h = useHistoryFile();
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => {
    fetchMeta().then(setMeta, () => {});
  }, []);
  const ap = useMemo(() => {
    const m = new Map<string, GeoAirport>();
    for (const a of [...(meta?.origins ?? []), ...(meta?.destinations ?? []), ...(meta?.viaDestinations ?? [])]) m.set(a.code, a);
    return m;
  }, [meta]);

  const data = useMemo(() => {
    if (!h) return null;
    const home = (k: string) => HOMES.includes(k.slice(0, 3)) || HOMES.includes(k.slice(4, 7));
    return {
      days: historyDays(h),
      records: recentRecords(h).filter((r) => home(r.key)),
      drops: weekDrops(h, 40).filter((r) => home(r.key)).slice(0, 15),
      lows: allTimeLows(h, HOMES, 20),
    };
  }, [h]);

  const route = (key: string) => {
    const [o, d] = key.split('-');
    const out = HOMES.includes(o);
    const dest = ap.get(out ? d : o);
    return (
      <>
        <span className="font-bold text-ink">
          {dest?.city ?? (out ? d : o)} {dest && <span aria-hidden="true">{flagEmoji(dest.countryCode)}</span>}
        </span>{' '}
        <span className="text-[13px] text-muted">{out ? FROM[o] : `powrót do ${d === 'KTW' ? 'Katowic' : 'Krakowa'}`}</span>
      </>
    );
  };
  const link = (key: string) => {
    const [o, d] = key.split('-');
    const dest = HOMES.includes(o) ? d : o;
    return `${import.meta.env.BASE_URL}?cel=${dest}&rabat=-100&sort=price`;
  };

  return (
    <ToolPage
      title="Rekordy cen"
      docTitle="Rekordy cen lotów z Katowic i Krakowa"
      Icon={Trophy}
      lead={
        <>
          Trasy, na których najtańszy lot jest najniższy od początku naszych pomiarów
          {data ? ` (${data.days} dni)` : ''}. Ceny w jedną stronę, dowolny termin w najbliższym półroczu.{' '}
          <a href="rss-rekordy.xml" className="inline-flex items-center gap-1 font-semibold text-cyan hover:underline">
            <Rss size={14} aria-hidden="true" /> Kanał RSS z rekordami
          </a>
        </>
      }
    >
      {!data && <div className="mt-5 h-64 animate-pulse rounded-xl bg-panel" />}
      {data && (
        <>
          <h2 className="mt-6 flex items-center gap-2 text-[20px] font-bold text-ink">
            <Trophy size={19} className="text-amber" aria-hidden="true" /> Nowe rekordy w ostatnim tygodniu
          </h2>
          {data.records.length === 0 && <p className="mt-2 text-ink-2">W tym tygodniu żadna trasa nie pobiła swojego rekordu — zajrzyj jutro.</p>}
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {data.records.slice(0, 30).map((r) => (
              <li key={r.key}>
                <a href={link(r.key)} className="flex items-center gap-3 rounded-xl border border-line bg-panel p-3 hover:border-cyan-dim">
                  <div className="min-w-0 flex-1 text-[15px]">
                    <p>{route(r.key)}</p>
                    <p className="text-[14px] text-ink-2">
                      <b className="text-[17px] tabular-nums text-green">{money(r.price)}</b> · wcześniej najmniej {money(r.prevMin)} · {dayShort(r.day)}
                      {r.current ? <span className="ml-1 whitespace-nowrap rounded bg-green/15 px-1.5 text-[12px] font-bold text-green">wciąż aktualne</span> : null}
                    </p>
                  </div>
                  <Spark values={h!.routes[r.key]} />
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
            <Panel>
              <h2 className="flex items-center gap-2 text-[18px] font-bold text-ink">
                <TrendingDown size={18} className="text-green" aria-hidden="true" /> Największe spadki w tydzień
              </h2>
              {data.drops.length === 0 && <p className="mt-2 text-ink-2">Za krótka historia albo brak spadków o co najmniej 10%.</p>}
              <table className="mt-2 w-full text-[14px]">
                <tbody>
                  {data.drops.map((d) => (
                    <tr key={d.key} className="border-t border-line first:border-0">
                      <td className="py-1.5">
                        <a href={link(d.key)} className="hover:underline">
                          {route(d.key)}
                        </a>
                      </td>
                      <td className="py-1.5 text-right tabular-nums text-muted line-through">{money(d.before)}</td>
                      <td className="py-1.5 text-right font-bold tabular-nums text-ink">{money(d.now)}</td>
                      <td className="py-1.5 text-right font-bold tabular-nums text-green">−{Math.round(-d.change * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel>
              <h2 className="flex items-center gap-2 text-[18px] font-bold text-ink">
                <Trophy size={18} className="text-cyan" aria-hidden="true" /> Najniższe ceny w historii
              </h2>
              <p className="text-[13px] text-muted">Najtańszy lot w jedną stronę z Katowic i Krakowa, jaki widzieliśmy na trasie — i ile kosztuje dziś.</p>
              <table className="mt-2 w-full text-[14px]">
                <tbody>
                  {data.lows.map((l) => (
                    <tr key={l.key} className="border-t border-line first:border-0">
                      <td className="py-1.5">
                        <a href={link(l.key)} className="hover:underline">
                          {route(l.key)}
                        </a>
                      </td>
                      <td className="py-1.5 text-right font-bold tabular-nums text-ink">{money(l.price)}</td>
                      <td className="py-1.5 text-right text-muted">{dayShort(l.day)}</td>
                      <td className={`py-1.5 text-right tabular-nums ${l.now != null && l.now <= l.price ? 'font-bold text-green' : 'text-ink-2'}`}>
                        {l.now != null ? `dziś ${money(l.now)}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
          <p className="mt-4 text-[13px] text-muted">
            Rekord = cena co najmniej 5% niższa niż najniższa wcześniej, przy co najmniej 5 dniach obserwacji trasy. Historia rośnie z każdym dniem, więc rekordy
            będą coraz bardziej znaczące.
          </p>
        </>
      )}
    </ToolPage>
  );
}
