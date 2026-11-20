/**
 * Przewodniki „Co warto zobaczyć” — moduł ładowany na żądanie (ok. 75 KB po kompresji),
 * żeby nie obciążał strony głównej.
 */
import type { CityGuide, Sight, WikiInfo } from '../../../shared/sights/types';

type GuidesModule = typeof import('../../../shared/sights/index');
type WikiModule = typeof import('../../../shared/sights/wiki');

let mod: Promise<GuidesModule> | null = null;
let wiki: Promise<WikiModule> | null = null;
/** Same opisy (ok. 70 KB po kompresji). */
export const loadGuides = () => (mod ??= import('../../../shared/sights/index'));
/** Położenie i zdjęcia z Wikipedii — osobny plik. */
export const loadWiki = () => (wiki ??= import('../../../shared/sights/wiki'));

export type { CityGuide, Sight, WikiInfo };
export { KIND_LABEL } from '../../../shared/sights/types';
export { GUIDE_TITLES } from '../../../shared/sights/titles';

/** Miniatura z Wikimedia w danej szerokości (330, 500, 960 — rozmiary z pamięci podręcznej Wikimedia). */
export const imgAt = (url: string | undefined, w: 330 | 500 | 960) => (url && url.includes('/thumb/') ? url.replace(/\/\d+px-/, `/${w}px-`) : url);

export const hoursLabel = (h: number) =>
  h < 1 ? `${Math.round(h * 60)} min` : h >= 7 ? 'cały dzień' : `${h.toLocaleString('pl-PL')} h`;

export const mapsLink = (lat: number, lon: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;

/** Przewodnik z danymi z Wikipedii dla każdego miejsca. */
export interface RichSight extends Sight {
  w: WikiInfo | null;
}
export interface RichGuide extends CityGuide {
  w: WikiInfo | null;
  sights: RichSight[];
}

export async function richGuide(code: string): Promise<RichGuide | null> {
  const [m, w] = await Promise.all([loadGuides(), loadWiki()]);
  const g = m.guideFor(code);
  if (!g) return null;
  return { ...g, w: w.wikiInfo(g.code), sights: g.sights.map((s) => ({ ...s, w: w.wikiInfo(`${g.code}/${s.id}`) })) };
}
