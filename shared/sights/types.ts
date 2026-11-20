/**
 * „Co warto zobaczyć”: krótkie przewodniki po kierunkach. Treść pisana ręcznie (po polsku), a położenie,
 * zdjęcie i link do Wikipedii dokłada skrypt `node scripts/build-sights.mjs` (plik wiki.json),
 * który przy okazji sprawdza, czy każde miejsce istnieje i leży w pobliżu lotniska.
 */

export type SightKind =
  | 'zabytek'
  | 'kosciol'
  | 'zamek'
  | 'muzeum'
  | 'widok'
  | 'park'
  | 'plac'
  | 'dzielnica'
  | 'rynek'
  | 'natura'
  | 'plaza'
  | 'wycieczka';

export const KIND_LABEL: Record<SightKind, string> = {
  zabytek: 'zabytek',
  kosciol: 'świątynia',
  zamek: 'zamek / twierdza',
  muzeum: 'muzeum',
  widok: 'punkt widokowy',
  park: 'park / ogród',
  plac: 'plac / ulica',
  dzielnica: 'dzielnica',
  rynek: 'targ / hala',
  natura: 'przyroda',
  plaza: 'plaża',
  wycieczka: 'wycieczka',
};

export interface Sight {
  /** Identyfikator w obrębie kierunku (z nazwy). */
  id: string;
  name: string;
  kind: SightKind;
  /** Ile czasu warto zarezerwować (godziny, z dojazdem w obrębie miasta). */
  hours: number;
  /** Artykuł Wikipedii: tytuł angielski albo "pl:Tytuł" — do zdjęcia, położenia i linku (link prowadzi do polskiej wersji, jeśli jest). */
  wiki: string | null;
  /** Dlaczego warto (1–2 zdania). */
  text: string;
  /** Praktyczna wskazówka (opcjonalnie). */
  tip?: string;
}

export interface CityGuide {
  /** Kod lotniska, pod którym jest przewodnik (pozostałe lotniska miasta — ALIASES). */
  code: string;
  /** Artykuł Wikipedii o mieście/regionie (zdjęcie nagłówka). */
  wiki: string | null;
  intro: string;
  sights: Sight[];
}

/** [nazwa, rodzaj, godziny, wiki, opis, wskazówka?] */
export type SightRow = [string, SightKind, number, string | null, string, string?];

export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const guide = (code: string, wiki: string | null, intro: string, rows: SightRow[]): CityGuide => ({
  code,
  wiki,
  intro,
  sights: rows.map(([name, kind, hours, w, text, tip]) => ({ id: slug(name), name, kind, hours, wiki: w, text, ...(tip ? { tip } : {}) })),
});

/** Dane z Wikipedii dokładane przez skrypt: położenie i zdjęcie z autorem i licencją. */
export interface WikiInfo {
  lat?: number;
  lon?: number;
  url?: string;
  img?: string;
  /** Strona pliku na Commons, autor, licencja. */
  file?: string;
  author?: string;
  license?: string;
}

/** Zapis w wiki.json (skrócony): u = "pl:Tytuł", i = ścieżka miniatury na Commons, f = nazwa pliku, a = autor, l = licencja. */
export interface WikiRaw {
  lat?: number;
  lon?: number;
  u?: string;
  i?: string;
  f?: string;
  a?: string;
  l?: string;
}

export const expandWiki = (r: WikiRaw | undefined): WikiInfo | null => {
  if (!r) return null;
  const [lang, ...t] = (r.u ?? '').split(':');
  return {
    lat: r.lat,
    lon: r.lon,
    url: r.u ? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(t.join(':').replace(/ /g, '_'))}` : undefined,
    img: r.i ? `https://upload.wikimedia.org/wikipedia/commons/${r.i}` : undefined,
    file: r.f ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(r.f.replace(/ /g, '_'))}` : undefined,
    author: r.a,
    license: r.l,
  };
};
