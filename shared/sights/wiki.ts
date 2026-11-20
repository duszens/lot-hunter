/**
 * Dane z Wikipedii do przewodników (położenie, zdjęcie, autor i licencja) — osobny moduł, bo jest większy niż same opisy.
 * Generuje `node scripts/build-sights.mjs` (plik wiki.json).
 */
import WIKI from './wiki.json' with { type: 'json' };
import { expandWiki, type WikiInfo, type WikiRaw } from './types.ts';

/** Klucz "KOD" (miasto) albo "KOD/id-miejsca". */
export const wikiInfo = (key: string): WikiInfo | null => expandWiki((WIKI as Record<string, WikiRaw>)[key]);
