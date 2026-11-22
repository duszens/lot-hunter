/**
 * Filtry strony → zapytanie do silnika okazji. Wspólne dla głównego wątku i wątku w tle (engine.worker.ts).
 */
import type { DealQuery, SortKey, TripType } from '../../../shared/engine';
import { addDays, todayPL } from '../../../shared/dates';
import { longWeekends, type LongWeekend } from '../../../shared/holidays';
import { schoolBreaks } from '../../../shared/school';
import type { TripSettings } from '../../../shared/trip';

export interface Filters {
  origins: string[];
  tripType: TripType;
  minNights: number;
  maxNights: number;
  month: string; // YYYY-MM lub ''
  /** Długi weekend (id z longWeekends: "start_end") — zastępuje miesiąc i liczbę nocy. */
  period: string;
  countries: string[];
  /** Jeden kierunek (kod IATA) albo ''. */
  dest: string;
  maxPrice: number | null;
  weekendOnly: boolean;
  mixAirports: boolean;
  minDiscount: number;
  maxLeave: number | null;
  minTemp: number | null;
  /** Woda w morzu od (°C). */
  minSea: number | null;
  /** Dzień (wschód–zachód słońca) od (h). */
  minDaylight: number | null;
  /** Najdłużej tyle minut lotu (null = bez znaczenia). */
  maxFlight?: number | null;
  /** Budżet na osobę: wszystko w cenie (zł). */
  budget: number | null;
  sort: SortKey;
  /** Planer: dowolny zakres dat wylotu (YYYY-MM-DD) — zastępuje miesiąc. */
  from?: string;
  to?: string;
  /** Planer: ile terminów na trasę i łącznie. */
  perRoute?: number;
  limit?: number;
  /** Planer: wszystkie terminy, nie tylko rozłożone w czasie. */
  allDates?: boolean;
  /** Ostatnia chwila: wylot od jutra przez 7 dni, wszystkie ceny, najlepszy termin na kierunek. */
  soon?: boolean;
  /** „Dokąd w moim terminie?”: konkretny dzień wylotu i powrotu (YYYY-MM-DD) z elastycznością ± flex dni. */
  out?: string;
  back?: string;
  flex?: number;
}

/** Filtry domyślne strony głównej (i podstawa zapytań z podstron). */
export const DEFAULT_FILTERS: Filters = {
  origins: ['KTW', 'KRK'],
  tripType: 'return',
  minNights: 2,
  maxNights: 7,
  month: '',
  period: '',
  out: '',
  back: '',
  flex: 0,
  soon: false,
  countries: [],
  dest: '',
  maxPrice: null,
  weekendOnly: false,
  mixAirports: true,
  minDiscount: 25,
  maxLeave: null,
  minTemp: null,
  minSea: null,
  minDaylight: null,
  maxFlight: null,
  budget: null,
  sort: 'score',
};

const monthRange = (month: string) => {
  if (!month) return { dateFrom: undefined, dateTo: undefined };
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { dateFrom: `${month}-01`, dateTo: `${month}-${String(last).padStart(2, '0')}` };
};

/** Długie weekendy na najbliższe pół roku (liczone lokalnie z kalendarza świąt). */
export const upcomingPeriods = (horizonDays = 180): LongWeekend[] => {
  const today = todayPL();
  return longWeekends(addDays(today, 1), addDays(today, horizonDays)).filter((w) => w.start > today);
};

/** Ferie i przerwy szkolne, które jeszcze się nie skończyły (w horyzoncie cen). */
export const upcomingSchool = (horizonDays = 180): LongWeekend[] => {
  const today = todayPL();
  return schoolBreaks(today).filter((w) => w.start <= addDays(today, horizonDays));
};

/**
 * Zapytanie do silnika: filtry ze strony + ustawienia wyjazdu.
 * Długi weekend: wylot dzień przed pierwszym dniem wolnym lub w pierwszy dzień, powrót w ostatni
 * albo przedostatni; wszystkie terminy (bez progu rabatu), najtańsze na górze.
 */
export function toQuery(f: Filters, origins: string[], trip?: TripSettings): DealQuery {
  const allowed = f.origins.filter((o) => origins.includes(o));
  const minNights = Math.min(30, Math.max(1, Math.round(f.minNights)));
  const period = f.period ? [...upcomingPeriods(400), ...schoolBreaks(todayPL())].find((w) => w.id === f.period) : undefined;
  const base: DealQuery = {
    origins: allowed.length ? allowed : origins,
    tripType: f.tripType,
    minNights,
    maxNights: Math.max(minNights, Math.min(30, Math.round(f.maxNights))),
    ...(f.from || f.to ? { dateFrom: f.from || undefined, dateTo: f.to || undefined } : monthRange(f.month)),
    maxPrice: f.maxPrice || undefined,
    countries: f.countries.length ? f.countries : undefined,
    dest: f.dest || undefined,
    weekendOnly: f.weekendOnly,
    mixAirports: f.mixAirports,
    // -100 = wszystkie ceny, także drożej niż zwykle (kalendarz weekendów, długie weekendy)
    // budżet: wszystkie terminy, które się w nim mieszczą (bez progu rabatu)
    minDiscount: f.budget ? -1 : Math.min(90, Math.max(-100, f.minDiscount)) / 100,
    maxLeave: f.maxLeave ?? undefined,
    minTemp: f.minTemp ?? undefined,
    minSea: f.minSea ?? undefined,
    minDaylight: f.minDaylight ?? undefined,
    maxFlightMin: f.maxFlight ?? undefined,
    budget: f.budget ?? undefined,
    perRoute: f.perRoute ?? 3,
    sort: f.sort,
    limit: f.limit ?? 120,
    allDates: f.allDates,
    trip,
  };
  // ostatnia chwila: wyloty w najbliższym tygodniu, bez progu rabatu (liczy się, że w ogóle jest tanio)
  if (f.soon && !f.out && !period) {
    const today = todayPL();
    return { ...base, dateFrom: addDays(today, 1), dateTo: addDays(today, 7), minDiscount: Math.min(base.minDiscount, 0), perRoute: 1 };
  }
  // własne daty: wszystkie kierunki w tym terminie, najtańsze w całości na górze, jeden termin na trasę
  if (f.out && !period) {
    const flex = Math.max(0, Math.min(3, f.flex ?? 0));
    const oneway = f.tripType === 'oneway' || !f.back;
    const nights = f.back ? Math.max(1, Math.round((Date.parse(f.back) - Date.parse(f.out)) / 864e5)) : 1;
    return {
      ...base,
      dateFrom: addDays(f.out, -flex),
      dateTo: addDays(f.out, flex),
      ...(oneway
        ? {}
        : {
            backFrom: addDays(f.back!, -flex),
            backTo: addDays(f.back!, flex),
            minNights: Math.max(1, nights - 2 * flex),
            maxNights: Math.min(30, nights + 2 * flex),
          }),
      weekendOnly: false,
      minDiscount: -1,
      perRoute: 1,
    };
  }
  if (!period || f.tripType === 'oneway') return base;
  // ferie: dowolny wyjazd mieszczący się w przerwie (wylot najwcześniej w piątek przed nią), wybrana liczba nocy
  if (period.school) {
    const today = todayPL();
    const start = addDays(period.start, -1) > today ? addDays(period.start, -1) : addDays(today, 1);
    return {
      ...base,
      dateFrom: start,
      dateTo: addDays(period.end, -1),
      backFrom: addDays(start, 1),
      backTo: period.end,
      maxNights: Math.min(base.maxNights, period.days),
      minNights: Math.min(base.minNights, period.days - 1),
      weekendOnly: false,
      minDiscount: -1,
      perRoute: 1,
    };
  }
  return {
    ...base,
    dateFrom: addDays(period.start, -1),
    dateTo: period.start,
    backFrom: addDays(period.end, -1),
    backTo: period.end,
    minNights: Math.max(1, period.days - 3),
    maxNights: period.days,
    weekendOnly: false,
    minDiscount: -1,
    perRoute: 1,
  };
}

