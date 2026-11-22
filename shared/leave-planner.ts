/**
 * Planer urlopu: jak rozłożyć N dni urlopu w roku, żeby mieć jak najwięcej dni wolnego w ciągu (wyjazdy).
 * Kandydaci: okna zaczynające się i kończące dniem wolnym (weekend, święto), 3–16 dni. Wybieramy najwyżej K okien,
 * które na siebie nie nachodzą, z sumą dni urlopu ≤ N i największą sumą dni wolnego — programowanie dynamiczne.
 */
import { addDays, diffDays } from './dates.ts';
import { holidayName, isWorkday } from './holidays.ts';

export interface LeaveWindow {
  start: string;
  end: string;
  /** Dni wolnego w ciągu (od pierwszego do ostatniego dnia). */
  days: number;
  /** Dni urlopu do wzięcia. */
  leave: number;
  leaveDates: string[];
  holidays: string[];
}

export interface LeavePlan {
  windows: LeaveWindow[];
  /** Suma dni wolnego w wybranych wyjazdach. */
  days: number;
  leave: number;
}

export interface LeaveQuery {
  year: number;
  /** Dni urlopu do rozłożenia. */
  leave: number;
  /** Najwyżej tyle wyjazdów. */
  trips: number;
  /** Jeden z wyjazdów latem (czerwiec–wrzesień), co najmniej 9 dni. */
  summer: boolean;
  /** Najwcześniejszy dzień (np. jutro, gdy rok już trwa). */
  from?: string;
  /** Najkrótszy wyjazd (dni), domyślnie 3. */
  minDays?: number;
}

const MAX_LEN = 16;
const MAX_LEAVE_PER_WINDOW = 10;

/** Wszystkie sensowne okna w roku. */
export function leaveWindows(year: number, from?: string, minDays = 3): LeaveWindow[] {
  const first = from && from > `${year}-01-01` ? from : `${year}-01-01`;
  const last = `${year}-12-31`;
  const n = diffDays(first, last) + 1;
  const dates = Array.from({ length: n }, (_, i) => addDays(first, i));
  const free = dates.map((d) => !isWorkday(d));
  const out: LeaveWindow[] = [];
  for (let s = 0; s < n; s++) {
    if (!free[s]) continue;
    // okno zaczyna się w pierwszym dniu wolnym po dniu roboczym (inaczej to samo okno o dzień krótsze)
    if (s > 0 && free[s - 1]) continue;
    let leave = 0;
    for (let e = s; e < Math.min(n, s + MAX_LEN); e++) {
      if (!free[e]) {
        leave++;
        if (leave > MAX_LEAVE_PER_WINDOW) break;
        continue;
      }
      // kończy się w ostatnim dniu wolnym przed dniem roboczym
      if (e + 1 < n && free[e + 1]) continue;
      const days = e - s + 1;
      if (days < minDays) continue;
      // każdy dzień urlopu musi dawać co najmniej 1,4 dnia wolnego (inaczej to zwykły urlop bez zysku)
      if (leave > 0 && days / leave < 1.4) continue;
      const span = dates.slice(s, e + 1);
      out.push({
        start: dates[s],
        end: dates[e],
        days,
        leave,
        leaveDates: span.filter((d) => isWorkday(d)),
        holidays: [...new Set(span.map(holidayName).filter((x): x is string => Boolean(x)))],
      });
    }
  }
  return out;
}

const isSummer = (w: LeaveWindow) => w.days >= 9 && w.start.slice(5, 7) >= '06' && w.end.slice(5, 7) <= '09';

/** Najlepszy plan: najwięcej dni wolnego, przy remisie mniej dni urlopu i wcześniejsze terminy. */
export function planLeave(q: LeaveQuery): LeavePlan {
  const ws = leaveWindows(q.year, q.from, q.minDays).sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0));
  // lato już minęło (planowanie pod koniec roku) albo nie mieści się w budżecie — bez tego warunku
  if (q.summer && !ws.some((w) => isSummer(w) && w.leave <= q.leave)) q = { ...q, summer: false };
  const W = ws.length;
  const B = Math.max(0, Math.min(40, q.leave));
  const K = Math.max(1, Math.min(8, q.trips));
  const F = q.summer ? 2 : 1;
  // poprzednie okno kończące się przed startem okna i, z co najmniej jednym dniem przerwy
  const prev = ws.map((w) => {
    let lo = 0;
    let hi = W - 1;
    let ans = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (ws[m].end < addDays(w.start, -1)) {
        ans = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return ans;
  });
  // dp[i][b][k][f] = najwięcej dni wolnego z okien 0..i-1; rozmiar (W+1)·(B+1)·(K+1)·F
  const S = (B + 1) * (K + 1) * F;
  const idx = (b: number, k: number, f: number) => (b * (K + 1) + k) * F + f;
  const dp = new Int32Array((W + 1) * S).fill(-1);
  const take = new Uint8Array((W + 1) * S);
  dp[idx(0, 0, 0)] = 0;
  for (let i = 1; i <= W; i++) {
    const w = ws[i - 1];
    const p = prev[i - 1] + 1; // stan „przed” oknem i (liczba rozważonych okien)
    const fw = q.summer && isSummer(w) ? 1 : 0;
    for (let b = 0; b <= B; b++)
      for (let k = 0; k <= K; k++)
        for (let f = 0; f < F; f++) {
          let best = dp[(i - 1) * S + idx(b, k, f)];
          let t = 0;
          if (k > 0 && b >= w.leave) {
            // f po wzięciu okna: 1, jeśli wcześniej 1 albo to okno jest letnie
            for (let f0 = 0; f0 < F; f0++) {
              if ((f0 | fw) !== f) continue;
              const v = dp[p * S + idx(b - w.leave, k - 1, f0)];
              if (v >= 0 && v + w.days > best) {
                best = v + w.days;
                t = 1 + f0;
              }
            }
          }
          dp[i * S + idx(b, k, f)] = best;
          take[i * S + idx(b, k, f)] = t;
        }
  }
  // najlepszy stan końcowy
  const fNeed = F - 1;
  let bb = -1;
  let bk = 0;
  let bv = -1;
  for (let b = 0; b <= B; b++)
    for (let k = 0; k <= K; k++) {
      const v = dp[W * S + idx(b, k, fNeed)];
      if (v > bv || (v === bv && b < bb)) {
        bv = v;
        bb = b;
        bk = k;
      }
    }
  if (bv < 0) return { windows: [], days: 0, leave: 0 };
  const picked: LeaveWindow[] = [];
  let i = W;
  let b = bb;
  let k = bk;
  let f = fNeed;
  while (i > 0) {
    const t = take[i * S + idx(b, k, f)];
    if (!t) {
      i--;
      continue;
    }
    const w = ws[i - 1];
    picked.push(w);
    b -= w.leave;
    k -= 1;
    f = t - 1;
    i = prev[i - 1] + 1;
  }
  picked.reverse();
  return { windows: picked, days: bv, leave: picked.reduce((a, w) => a + w.leave, 0) };
}
