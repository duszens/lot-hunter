/**
 * Bagaż podręczny u linii latających z Katowic i Krakowa — wymiary i waga (orientacyjnie, stan XI 2026).
 * Linie często zmieniają zasady i taryfy: przed lotem sprawdź na stronie przewoźnika.
 * Wymiary w cm (z kółkami i rączkami), waga w kg (null = linia nie podaje limitu).
 */

export interface BagRule {
  /** Wymiary [cm] w kolejności podawanej przez linię. */
  dims: [number, number, number];
  kg: number | null;
  /** Kiedy przysługuje, np. „w każdej taryfie”, „z Priority”. */
  when: string;
}

export interface CarrierBags {
  id: string;
  name: string;
  /** Nazwy przewoźnika w danych o lotach (do dopasowania tras). */
  aliases: string[];
  /** Mały bagaż pod fotel, w cenie biletu. */
  free: BagRule;
  /** Walizka kabinowa do schowka nad głową (null = brak takiej opcji). */
  cabin: BagRule | null;
  note?: string;
}

export const BAGS_ASOF = 'XI 2026';

export const CARRIER_BAGS: CarrierBags[] = [
  {
    id: 'ryanair',
    name: 'Ryanair',
    aliases: ['Ryanair', 'Malta Air', 'Buzz', 'Lauda', 'FR'],
    free: { dims: [40, 30, 20], kg: null, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 20], kg: 10, when: 'z Priority (pierwszeństwo wejścia) albo w taryfie Regular' },
    note: 'Bez Priority walizkę 10 kg można nadać przy stanowisku (opcja „10 kg bagaż rejestrowany”, 55×40×20 cm).',
  },
  {
    id: 'wizz',
    name: 'Wizz Air',
    aliases: ['Wizz Air', 'Wizz Air Malta', 'W6'],
    free: { dims: [40, 30, 20], kg: 10, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 10, when: 'z WIZZ Priority' },
  },
  {
    id: 'lot',
    name: 'LOT',
    aliases: ['LOT', 'LO'],
    free: { dims: [40, 30, 15], kg: null, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w taryfach Standard i wyższych (w Saver na trasach europejskich bywa tylko mały bagaż)' },
  },
  {
    id: 'easyjet',
    name: 'easyJet',
    aliases: ['easyJet', 'U2', 'EC', 'DS'],
    free: { dims: [45, 36, 20], kg: 15, when: 'w każdej taryfie' },
    cabin: { dims: [56, 45, 25], kg: 15, when: 'z miejscem Up Front lub Extra Legroom albo w taryfie FLEXI' },
  },
  {
    id: 'lufthansa',
    name: 'Lufthansa, Austrian, Swiss, Air Dolomiti',
    aliases: ['Lufthansa', 'Austrian', 'Swiss', 'Air Dolomiti', 'LH', 'OS', 'LX', 'EN'],
    free: { dims: [40, 30, 10], kg: 8, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w taryfach Classic i wyższych (w Economy Light na trasach europejskich bywa tylko mały bagaż)' },
  },
  {
    id: 'eurowings',
    name: 'Eurowings',
    aliases: ['Eurowings', 'EW'],
    free: { dims: [40, 30, 25], kg: null, when: 'w taryfie Basic' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w taryfach Smart i Biz' },
  },
  {
    id: 'klm',
    name: 'KLM',
    aliases: ['KLM', 'KL'],
    free: { dims: [40, 30, 15], kg: null, when: 'w każdej taryfie' },
    cabin: { dims: [55, 35, 25], kg: 12, when: 'w każdej taryfie (12 kg łącznie z małym bagażem)' },
  },
  {
    id: 'sas',
    name: 'SAS',
    aliases: ['SAS', 'SK'],
    free: { dims: [40, 30, 15], kg: null, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w taryfach SAS Go Smart i wyższych' },
  },
  {
    id: 'norwegian',
    name: 'Norwegian',
    aliases: ['Norwegian', 'DY', 'D8'],
    free: { dims: [38, 30, 20], kg: 10, when: 'w każdej taryfie (10 kg łącznie z walizką, jeśli ją masz)' },
    cabin: { dims: [55, 40, 23], kg: 10, when: 'w taryfach LowFare+ i wyższych' },
  },
  {
    id: 'turkish',
    name: 'Turkish Airlines',
    aliases: ['Turkish Airlines', 'TK'],
    free: { dims: [40, 30, 15], kg: 4, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w każdej taryfie' },
  },
  {
    id: 'pegasus',
    name: 'Pegasus',
    aliases: ['Pegasus', 'PC'],
    free: { dims: [40, 30, 15], kg: 2, when: 'w taryfie Basic' },
    cabin: { dims: [55, 40, 20], kg: 8, when: 'w taryfach Essentials i wyższych' },
  },
  {
    id: 'sunexpress',
    name: 'SunExpress',
    aliases: ['SunExpress', 'XQ'],
    free: { dims: [40, 30, 15], kg: null, when: 'w każdej taryfie' },
    cabin: { dims: [55, 40, 23], kg: 8, when: 'w taryfach z bagażem kabinowym' },
  },
  {
    id: 'vueling',
    name: 'Vueling',
    aliases: ['Vueling', 'VY'],
    free: { dims: [40, 30, 20], kg: null, when: 'w taryfie Basic' },
    cabin: { dims: [55, 40, 20], kg: 10, when: 'w taryfach Optima i TimeFlex' },
  },
  {
    id: 'jet2',
    name: 'Jet2',
    aliases: ['Jet2', 'LS'],
    free: { dims: [56, 45, 25], kg: 10, when: 'w każdej taryfie (walizka kabinowa w cenie)' },
    cabin: null,
  },
  {
    id: 'enter',
    name: 'Enter Air (loty czarterowe biur podróży)',
    aliases: ['Enter Air', 'E4'],
    free: { dims: [55, 40, 20], kg: 5, when: 'w każdej taryfie' },
    cabin: null,
    note: 'W lotach czarterowych zasady ustala też biuro podróży — sprawdź w umowie.',
  },
];

export type Fit = 'free' | 'cabin' | 'none';

const sorted = (d: number[]) => [...d].sort((a, b) => b - a);

/** Czy torba mieści się w wymiarach (można ją obrócić; każdy wymiar ≤ limitu po posortowaniu). */
export function fitsDims(bag: [number, number, number], rule: [number, number, number]) {
  const a = sorted(bag);
  const b = sorted(rule);
  return a.every((x, i) => x <= b[i]);
}

export const fitsRule = (bag: [number, number, number], kg: number | null, r: BagRule) => fitsDims(bag, r.dims) && (r.kg == null || kg == null || kg <= r.kg);

/** Jak polecisz z tą torbą: za darmo pod fotelem, jako walizka kabinowa (zwykle dopłata) czy tylko nadana. */
export function bagFit(c: CarrierBags, bag: [number, number, number], kg: number | null): Fit {
  if (fitsRule(bag, kg, c.free)) return 'free';
  if (c.cabin && fitsRule(bag, kg, c.cabin)) return 'cabin';
  return 'none';
}

/** Typowe torby i walizki do szybkiego wyboru. */
export const BAG_PRESETS: { label: string; dims: [number, number, number]; kg: number }[] = [
  { label: 'mały plecak 40×30×20', dims: [40, 30, 20], kg: 6 },
  { label: 'plecak miejski 45×30×20', dims: [45, 30, 20], kg: 7 },
  { label: 'walizka kabinowa 55×40×20', dims: [55, 40, 20], kg: 9 },
  { label: 'walizka kabinowa 55×40×23', dims: [55, 40, 23], kg: 10 },
  { label: 'walizka 55×35×25 (np. Samsonite)', dims: [55, 35, 25], kg: 9 },
  { label: 'torba podróżna 50×30×25', dims: [50, 30, 25], kg: 8 },
];

export const dimsLabel = (d: number[]) => d.join('×');

/** Przewoźnik z danych o locie → zasady bagażu (null = nie mamy). */
export const bagsForCarrier = (carrier: string | null | undefined) =>
  carrier ? (CARRIER_BAGS.find((c) => c.aliases.some((a) => a.toLowerCase() === carrier.toLowerCase())) ?? null) : null;
