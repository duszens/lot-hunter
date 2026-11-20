/**
 * Przewodniki „Co warto zobaczyć” dla kierunków — zbiór z plików regionalnych.
 * Strona ładuje ten moduł osobno (dynamiczny import), więc nie obciąża strony głównej.
 */
import type { CityGuide } from './types.ts';
import { GUIDES_ES } from './es.ts';
import { GUIDES_IT } from './it.ts';
import { GUIDES_UK } from './uk.ts';
import { GUIDES_WEST } from './west.ts';
import { GUIDES_CENTRAL } from './central.ts';
import { GUIDES_NORTH } from './north.ts';
import { GUIDES_SOUTH } from './south.ts';
import { GUIDES_FAR } from './far.ts';

export * from './types.ts';

export const GUIDES: Record<string, CityGuide> = Object.fromEntries(
  [...GUIDES_ES, ...GUIDES_IT, ...GUIDES_UK, ...GUIDES_WEST, ...GUIDES_CENTRAL, ...GUIDES_NORTH, ...GUIDES_SOUTH, ...GUIDES_FAR].map((g) => [g.code, g]),
);

/** Inne lotniska tego samego miasta → kod przewodnika. */
export const ALIASES: Record<string, string> = {
  BBU: 'OTP',
  PIK: 'GLA',
  LTN: 'STN',
  LGW: 'STN',
  MME: 'NCL',
  BVA: 'CDG',
  CIA: 'FCO',
  VST: 'ARN',
  WMI: 'WAW',
  TSF: 'VCE',
  LBC: 'HAM',
};

export { GUIDE_TITLES } from './titles.ts';

export const guideFor = (code: string): CityGuide | null => GUIDES[ALIASES[code] ?? code] ?? null;
