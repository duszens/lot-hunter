/**
 * „Co spakować?” (?pakowanie=AGP&m=1&n=4&bag=cabin): lista dopasowana do pogody w miejscu i miesiącu, długości
 * wyjazdu, bagażu i kraju. Odhaczone rzeczy zapamiętane w przeglądarce (osobno dla każdego wyjazdu).
 */
import { useEffect, useMemo, useState } from 'react';
import { Printer, RotateCcw, Shirt } from 'lucide-react';
import { fetchMeta, type GeoAirport, type Meta } from '../lib/api';
import { packingList, type PackInput } from '../../../shared/packing';
import { MONTH_NAMES } from '../../../shared/best-months';
import { todayPL } from '../../../shared/dates';
import { flagEmoji } from '../lib/format';
import { Choice, Panel, ToolPage, input } from './ToolUi';

type Bag = PackInput['bag'];
const KEY = 'lh-pack';

function loadChecked(id: string): Set<string> {
  try {
    return new Set((JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string[]>)[id] ?? []);
  } catch {
    return new Set();
  }
}
function saveChecked(id: string, s: Set<string>) {
  let all: Record<string, string[]> = {};
  try {
    all = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    // uszkodzony zapis — zaczynamy od nowa
  }
  all[id] = [...s];
  // najwyżej 20 ostatnich list
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 20))) delete all[k];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export default function PackingPage() {
  const p = new URLSearchParams(location.search);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [code, setCode] = useState((p.get('pakowanie') ?? '').toUpperCase());
  const [month, setMonth] = useState(Number(p.get('m')) || Number(todayPL().slice(5, 7)));
  const [nights, setNights] = useState(Number(p.get('n')) || 3);
  const [bag, setBag] = useState<Bag>((['none', 'cabin', 'checked'] as const).find((b) => b === p.get('bag')) ?? 'cabin');
  const [kids, setKids] = useState(p.get('dzieci') === '1');
  const id = `${code}-${month}-${nights}-${bag}-${kids ? 1 : 0}`;
  const [checked, setChecked] = useState<Set<string>>(() => loadChecked(id));

  useEffect(() => {
    fetchMeta().then(setMeta, () => {});
  }, []);
  useEffect(() => setChecked(loadChecked(id)), [id]);
  useEffect(() => {
    const q = new URLSearchParams({ pakowanie: code, m: String(month), n: String(nights), bag, ...(kids ? { dzieci: '1' } : {}) });
    history.replaceState(null, '', `?${q.toString().replace('pakowanie=&', 'pakowanie&')}`);
  }, [code, month, nights, bag, kids]);

  const dests = useMemo(() => {
    if (!meta) return [] as GeoAirport[];
    const m = new Map<string, GeoAirport>();
    for (const a of [...meta.destinations, ...(meta.viaDestinations ?? [])]) m.set(a.code, a);
    return [...m.values()].sort((a, b) => a.city.localeCompare(b.city, 'pl'));
  }, [meta]);
  const dest = dests.find((a) => a.code === code) ?? null;
  const list = useMemo(() => (dest ? packingList({ code: dest.code, countryCode: dest.countryCode, month, nights, bag, kids }) : null), [dest, month, nights, bag, kids]);
  const total = list?.groups.reduce((a, g) => a + g.items.length, 0) ?? 0;
  const done = list?.groups.reduce((a, g) => a + g.items.filter((i) => checked.has(i.id)).length, 0) ?? 0;

  const toggle = (item: string) => {
    const s = new Set(checked);
    if (s.has(item)) s.delete(item);
    else s.add(item);
    setChecked(s);
    saveChecked(id, s);
  };

  return (
    <ToolPage
      title="Co spakować?"
      docTitle="Co spakować na wyjazd — lista według pogody i bagażu"
      Icon={Shirt}
      lead="Lista rzeczy dopasowana do pogody w danym miejscu i miesiącu (normy z wielu lat), długości wyjazdu i bagażu. Odhaczaj, co już masz — zapamiętamy to w tej przeglądarce."
    >
      <Panel className="mt-5 grid gap-4 print:hidden md:grid-cols-2">
        <label className="text-[14px] font-semibold text-ink">
          Dokąd
          <select value={code} onChange={(e) => setCode(e.target.value)} className={`${input} mt-1 block w-full`}>
            <option value="">— wybierz miasto —</option>
            {dests.map((a) => (
              <option key={a.code} value={a.code}>
                {a.city}, {a.country}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[14px] font-semibold text-ink">
          Miesiąc
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={`${input} mt-1 block w-full`}>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <Choice<number>
          q="Ile nocy?"
          value={nights}
          onChange={setNights}
          options={[
            [1, '1'],
            [2, '2'],
            [3, '3'],
            [4, '4'],
            [5, '5'],
            [7, '7'],
            [10, '10'],
            [14, '14'],
          ]}
        />
        <Choice<Bag>
          q="Bagaż"
          value={bag}
          onChange={setBag}
          options={[
            ['none', 'tylko pod fotel'],
            ['cabin', 'walizka kabinowa'],
            ['checked', 'bagaż rejestrowany'],
          ]}
        />
        <label className="inline-flex items-center gap-2 text-[15px] text-ink-2">
          <input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} /> jadę z dziećmi
        </label>
      </Panel>

      {!dest && <p className="mt-5 text-ink-2">Wybierz miasto, żeby zobaczyć listę.</p>}
      {dest && list && (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-bold text-ink">
                {dest.city} <span aria-hidden="true">{flagEmoji(dest.countryCode)}</span>, {MONTH_NAMES[month - 1]}, {nights} {nights === 1 ? 'noc' : nights < 5 ? 'noce' : 'nocy'}
              </h2>
              {list.weather && (
                <p className="text-[15px] text-ink-2">
                  Zwykle {Math.round(list.weather.tmax)}°C w dzień · {list.weather.rainDays} {list.weather.rainDays === 1 ? 'dzień' : 'dni'} z deszczem w miesiącu · ok. {Math.round(list.weather.sun)} h słońca dziennie
                  {list.weather.sea != null && ` · morze ${Math.round(list.weather.sea)}°C`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 print:hidden">
              <span className="font-mono text-[14px] tabular-nums text-muted">
                {done}/{total}
              </span>
              <button type="button" onClick={() => (setChecked(new Set()), saveChecked(id, new Set()))} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[14px] font-semibold text-ink-2 hover:text-ink">
                <RotateCcw size={15} aria-hidden="true" /> Od nowa
              </button>
              <button type="button" onClick={() => print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[14px] font-semibold text-ink-2 hover:text-ink">
                <Printer size={15} aria-hidden="true" /> Drukuj
              </button>
            </div>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-2 print:hidden">
            <div className="h-full bg-green transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <div className="mt-4 columns-1 gap-4 md:columns-2">
            {list.groups.map((g) => (
              <Panel key={g.title} className="mb-4 break-inside-avoid">
                <h3 className="text-[16px] font-bold text-ink">{g.title}</h3>
                <ul className="mt-1.5 space-y-1">
                  {g.items.map((i) => (
                    <li key={i.id}>
                      <label className="flex cursor-pointer gap-2 text-[15px]">
                        <input type="checkbox" checked={checked.has(i.id)} onChange={() => toggle(i.id)} className="mt-1 accent-[var(--green)]" />
                        <span className={checked.has(i.id) ? 'text-muted line-through' : 'text-ink'}>
                          {i.text}
                          {i.why && <span className="text-[13px] text-muted"> — {i.why}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </Panel>
            ))}
          </div>
          <Panel>
            <h3 className="text-[16px] font-bold text-ink">Bagaż i kontrola bezpieczeństwa</h3>
            <ul className="mt-1.5 space-y-1 text-[15px] text-ink-2">
              {list.limits.map((l) => (
                <li key={l}>• {l}</li>
              ))}
            </ul>
            <p className="mt-2 text-[14px] print:hidden">
              <a href="?bagaz" className="font-semibold text-cyan hover:underline">
                Sprawdź, czy Twoja torba się zmieści
              </a>
              {' · '}
              <a href={`?zobacz=${dest.code}`} className="font-semibold text-cyan hover:underline">
                Co zobaczyć: {dest.city}
              </a>
            </p>
          </Panel>
        </>
      )}
    </ToolPage>
  );
}
