/**
 * „Czy mój bagaż się zmieści?” (?bagaz): wymiary i waga torby → u których linii poleci za darmo pod fotelem,
 * jako walizka kabinowa (zwykle dopłata), a gdzie tylko jako bagaż rejestrowany.
 */
import { useEffect, useMemo, useState } from 'react';
import { BaggageClaim } from 'lucide-react';
import { BAGS_ASOF, BAG_PRESETS, CARRIER_BAGS, bagFit, dimsLabel, type Fit } from '../../../shared/cabin-bags';
import { bagPrice } from '../../../shared/trip';
import { Panel, ToolPage, chip, input } from './ToolUi';

const KEY = 'lh-bag';
const FIT: Record<Fit, { label: string; cls: string }> = {
  free: { label: 'za darmo pod fotelem', cls: 'text-green' },
  cabin: { label: 'jako walizka kabinowa', cls: 'text-amber' },
  none: { label: 'tylko jako bagaż rejestrowany', cls: 'text-magenta' },
};

/** Rzut z przodu: obrys limitu linii i torba (dwa największe wymiary), w skali. */
function Outline({ bag, limit, fit }: { bag: number[]; limit: number[]; fit: Fit }) {
  const b = [...bag].sort((x, y) => y - x);
  const l = [...limit].sort((x, y) => y - x);
  const max = Math.max(b[0], l[0], 1);
  const s = 72 / max;
  const color = fit === 'none' ? 'var(--magenta)' : fit === 'cabin' ? 'var(--amber)' : 'var(--green)';
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true" className="shrink-0">
      <rect x={6} y={78 - l[0] * s} width={l[1] * s} height={l[0] * s} fill="none" stroke="var(--line-2)" strokeDasharray="4 3" strokeWidth={1.5} />
      <rect x={6} y={78 - b[0] * s} width={b[1] * s} height={b[0] * s} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

export default function BagsPage() {
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null') as { dims: [number, number, number]; kg: number } | null;
    } catch {
      return null;
    }
  })();
  const [dims, setDims] = useState<[number, number, number]>(saved?.dims ?? [40, 30, 20]);
  const [kg, setKg] = useState<number>(saved?.kg ?? 7);
  const [km, setKm] = useState(1200);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ dims, kg }));
  }, [dims, kg]);

  const rows = useMemo(() => CARRIER_BAGS.map((c) => ({ c, fit: bagFit(c, dims, kg) })), [dims, kg]);
  const free = rows.filter((r) => r.fit === 'free').length;
  const setDim = (i: number, v: number) => setDims((d) => d.map((x, j) => (j === i ? Math.max(0, Math.min(120, v)) : x)) as [number, number, number]);

  return (
    <ToolPage
      title="Czy mój bagaż się zmieści?"
      docTitle="Wymiary bagażu podręcznego — Ryanair, Wizz Air, LOT i inne linie"
      Icon={BaggageClaim}
      lead="Wpisz wymiary torby lub walizki (z kółkami i rączką) i jej wagę. Zobaczysz, u których linii poleci za darmo, a gdzie trzeba dopłacić."
    >
      <Panel className="mt-5">
        <div className="flex flex-wrap items-end gap-3">
          {(['długość', 'szerokość', 'głębokość'] as const).map((label, i) => (
            <label key={label} className="text-[14px] font-semibold text-ink">
              {label} (cm)
              <input type="number" min={0} max={120} value={dims[i]} onChange={(e) => setDim(i, Number(e.target.value) || 0)} className={`${input} mt-1 block w-24`} />
            </label>
          ))}
          <label className="text-[14px] font-semibold text-ink">
            waga (kg)
            <input type="number" min={0} max={40} step={0.5} value={kg} onChange={(e) => setKg(Math.max(0, Number(e.target.value) || 0))} className={`${input} mt-1 block w-24`} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {BAG_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => (setDims(p.dims), setKg(p.kg))}
              aria-pressed={dimsLabel(p.dims) === dimsLabel(dims)}
              className={chip(dimsLabel(p.dims) === dimsLabel(dims))}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-[15px] text-ink-2">
          Torba {dimsLabel(dims)} cm, {kg.toLocaleString('pl-PL')} kg:{' '}
          <b className="text-ink">
            za darmo u {free} z {rows.length} linii
          </b>
          .
        </p>
      </Panel>

      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {rows.map(({ c, fit }) => {
          const limit = fit === 'cabin' && c.cabin ? c.cabin : c.free;
          return (
            <li key={c.id} className="flex gap-3 rounded-xl border border-line bg-panel p-3">
              <Outline bag={dims} limit={fit === 'none' && c.cabin ? c.cabin.dims : limit.dims} fit={fit} />
              <div className="min-w-0 flex-1 text-[14px]">
                <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-[16px] font-bold text-ink">{c.name}</span>
                  <span className={`font-semibold ${FIT[fit].cls}`}>{FIT[fit].label}</span>
                </p>
                <p className="text-ink-2">
                  Pod fotel: {dimsLabel(c.free.dims)} cm{c.free.kg ? `, ${c.free.kg} kg` : ''} — {c.free.when}
                </p>
                {c.cabin && (
                  <p className="text-ink-2">
                    Walizka kabinowa: {dimsLabel(c.cabin.dims)} cm{c.cabin.kg ? `, ${c.cabin.kg} kg` : ''} — {c.cabin.when}
                  </p>
                )}
                {c.note && <p className="text-muted">{c.note}</p>}
              </div>
            </li>
          );
        })}
      </ul>

      <Panel className="mt-4">
        <h2 className="text-[18px] font-bold text-ink">Ile kosztuje dopłata u Ryanaira i Wizz Aira?</h2>
        <label className="mt-2 flex flex-wrap items-center gap-2 text-[15px] text-ink-2">
          Długość trasy
          <select value={km} onChange={(e) => setKm(Number(e.target.value))} className={input}>
            <option value={600}>do 800 km (Berlin, Wiedeń, Praga)</option>
            <option value={1200}>800–1600 km (Londyn, Paryż, Mediolan, Rzym)</option>
            <option value={2000}>1600–2500 km (Hiszpania, Grecja, Cypr)</option>
            <option value={3000}>ponad 2500 km (Wyspy Kanaryjskie, Maroko)</option>
          </select>
        </label>
        <table className="mt-3 w-full max-w-lg text-[15px]">
          <thead>
            <tr className="text-left text-[13px] uppercase tracking-wide text-muted">
              <th className="py-1 font-semibold">za jeden lot</th>
              <th className="py-1 font-semibold">poza sezonem</th>
              <th className="py-1 font-semibold">lipiec–sierpień</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-ink-2">
            <tr className="border-t border-line">
              <th className="py-1.5 text-left font-semibold text-ink">walizka kabinowa 10 kg</th>
              <td>ok. {bagPrice('cabin', km, '2027-03-10')} zł</td>
              <td>ok. {bagPrice('cabin', km, '2027-07-10')} zł</td>
            </tr>
            <tr className="border-t border-line">
              <th className="py-1.5 text-left font-semibold text-ink">bagaż rejestrowany 20 kg</th>
              <td>ok. {bagPrice('checked', km, '2027-03-10')} zł</td>
              <td>ok. {bagPrice('checked', km, '2027-07-10')} zł</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-[13px] text-muted">
          Ceny przy zakupie razem z biletem; dokupione później lub na lotnisku zwykle dwa razy drożej. Za zbyt dużą torbę przy bramce Ryanair i Wizz Air
          pobierają nawet 50–75 €.
        </p>
      </Panel>
      <p className="mt-4 text-[13px] text-muted">
        Wymiary orientacyjne, stan {BAGS_ASOF}. Linie zmieniają zasady i taryfy — przed lotem sprawdź warunki biletu na stronie przewoźnika. Wymiary mierzymy z
        kółkami i rączkami; torbę wolno obrócić, ale miękka torba musi się zmieścić w ramce do mierzenia.
      </p>
    </ToolPage>
  );
}
