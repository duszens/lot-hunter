/**
 * Kiedy jechać: tabela 12 miesięcy (temperatura w dzień, dni z deszczem, słońce, morze, długość dnia)
 * z oceną i wyróżnionymi najlepszymi miesiącami.
 */
import { bestSummary, monthsFor } from '../../../shared/best-months';

const SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const dec = (x: number) => x.toLocaleString('pl-PL', { maximumFractionDigits: 1 });

export function BestMonths({ code, lat, lon }: { code: string; lat?: number | null; lon?: number | null }) {
  const rows = monthsFor(code, lat, lon);
  if (!rows) return null;
  const hasSea = rows.some((r) => r.sea != null);
  const now = new Date().getMonth();
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">Kiedy jechać</h2>
      <p className="mt-1 text-[15px] font-semibold text-ink">{bestSummary(rows)}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[19rem] text-[13px] tabular-nums">
          <thead>
            <tr className="text-left text-[11px] text-muted">
              <th className="py-1 pr-2 font-semibold">mies.</th>
              <th className="py-1 pr-2 font-semibold" title="Średnia temperatura maksymalna">°C</th>
              <th className="py-1 pr-2 font-semibold" title="Dni z deszczem w miesiącu">deszcz</th>
              <th className="py-1 pr-2 font-semibold" title="Godziny słońca dziennie">słońce</th>
              {hasSea && <th className="py-1 pr-2 font-semibold" title="Temperatura wody w morzu">morze</th>}
              <th className="py-1 font-semibold">ocena</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month} className={`border-t border-line ${r.best ? 'text-ink' : 'text-ink-2'}`}>
                <th className={`py-1 pr-2 text-left font-semibold ${r.month === now ? 'underline decoration-cyan underline-offset-2' : ''}`}>
                  {SHORT[r.month]}
                </th>
                <td className="py-1 pr-2">{Math.round(r.tmax)}</td>
                <td className="py-1 pr-2">{r.rainDays}</td>
                <td className="py-1 pr-2">{dec(r.sunHours)} h</td>
                {hasSea && <td className="py-1 pr-2">{r.sea != null ? Math.round(r.sea) : '—'}</td>}
                <td className="py-1">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-12 overflow-hidden rounded-full bg-line" aria-hidden="true">
                      <span className={`block h-full ${r.best ? 'bg-cyan' : 'bg-line-2'}`} style={{ width: `${r.score}%` }} />
                    </span>
                    {r.score}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-muted">
        Średnie z lat 2020–2024 (Open-Meteo). Ocena: temperatura 21–27°C, mało deszczu, dużo słońca{hasSea ? ', ciepłe morze' : ''}.
        {rows[0].dayHours != null && ` Dzień: od ${dec(Math.min(...rows.map((r) => r.dayHours!)))} h zimą do ${dec(Math.max(...rows.map((r) => r.dayHours!)))} h latem.`}
      </p>
    </div>
  );
}
