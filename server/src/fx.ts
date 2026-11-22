/**
 * Siła złotego w krajach docelowych: kurs dziś i rok temu z NBP (tabela A — dzienna, tabela B — tygodniowa).
 * Wynik trafia do meta.fx (kod kraju → waluta, kurs, zmiana w rok).
 */
import { getJson } from './http.ts';
import { addDays, todayPL } from './dates.ts';
import { COUNTRY_CURRENCY } from '../../shared/currency.ts';
import type { FxInfo } from '../../shared/static-data.ts';

type NbpTable = { effectiveDate: string; rates: { code: string; mid: number }[] }[];

/** Ostatnia tabela z okna kilkunastu dni kończącego się w dniu `day` (tabele B są raz w tygodniu). */
async function tableAt(table: 'a' | 'b', day: string | 'last') {
  // API NBP bywa kapryśne (ten sam adres raz daje 404, raz 200) — ponawiamy, przy drugiej próbie z szerszym oknem;
  // bieżący kurs: adres „ostatnia tabela”, który nie zależy od zakresu dat
  for (let attempt = 0; ; attempt++) {
    try {
      const path = day === 'last' ? `${table}/last/1` : `${table}/${addDays(day, attempt ? -30 : -16)}/${day}`;
      const t = await getJson<NbpTable>(`https://api.nbp.pl/api/exchangerates/tables/${path}/?format=json`);
      const last = t[t.length - 1];
      return { date: last.effectiveDate, rates: new Map(last.rates.map((r) => [r.code, r.mid])) };
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

const EMPTY = { date: '', rates: new Map<string, number>() };

/** Jednostka do pokazania: 1 EUR = 4,25 zł, ale 100 HUF = 1,10 zł. */
const unitFor = (rate: number) => (rate < 0.005 ? 1000 : rate < 0.5 ? 100 : 1);

export async function fetchFx(countries: string[]): Promise<Record<string, FxInfo>> {
  const today = todayPL();
  const yearAgo = addDays(today, -365);
  // tabela A (główne waluty) jest konieczna; tabela B (rzadsze waluty) opcjonalna — jej brak nie kasuje reszty kursów
  const [aNow, bNow, aOld, bOld] = await Promise.all([
    tableAt('a', 'last'),
    tableAt('b', 'last').catch(() => EMPTY),
    tableAt('a', yearAgo),
    tableAt('b', yearAgo).catch(() => EMPTY),
  ]);
  const out: Record<string, FxInfo> = {};
  for (const cc of countries) {
    const cur = COUNTRY_CURRENCY[cc];
    if (!cur) continue;
    const now = aNow.rates.get(cur) ?? bNow.rates.get(cur);
    const old = aOld.rates.get(cur) ?? bOld.rates.get(cur);
    if (!now || !old) continue;
    const unit = unitFor(now);
    out[cc] = {
      currency: cur,
      rate: Math.round(now * unit * 10000) / 10000,
      unit,
      change: Math.round((old / now - 1) * 1000) / 1000,
      date: aNow.rates.has(cur) ? aNow.date : bNow.date,
    };
  }
  return out;
}
