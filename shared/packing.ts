/**
 * Lista rzeczy do spakowania dopasowana do wyjazdu: pogoda (normy klimatyczne), morze, długość pobytu, bagaż
 * i kraj (gniazdka, waluta, dokument). Reguły proste i jawne — bez AI.
 */
import { CLIMATE } from './climate.ts';
import { SEA } from './sea.ts';
import { COUNTRY_INFO } from './travel-info.ts';
import { COUNTRY_CURRENCY } from './currency.ts';

export interface PackInput {
  /** Kod lotniska docelowego (do klimatu i morza). */
  code: string;
  countryCode: string;
  /** Miesiąc wyjazdu 1–12. */
  month: number;
  nights: number;
  bag: 'none' | 'cabin' | 'checked';
  /** Wyjazd z dziećmi. */
  kids?: boolean;
}

export interface PackItem {
  id: string;
  text: string;
  /** Dlaczego na liście (np. „zwykle 28°C”). */
  why?: string;
}

export interface PackGroup {
  title: string;
  items: PackItem[];
}

export interface PackList {
  /** Pogoda w skrócie (null = brak danych). */
  weather: { tmax: number; rainDays: number; sun: number; sea: number | null } | null;
  groups: PackGroup[];
  /** Ograniczenia bagażu podręcznego (płyny itp.). */
  limits: string[];
}

const n = (k: number, one: string, few: string, many: string) => `${k} ${k === 1 ? one : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 10 || k % 100 >= 20) ? few : many}`;

export function packingList(p: PackInput): PackList {
  const c = CLIMATE[p.code]?.[p.month - 1] ?? null;
  const sea = SEA[p.code]?.[p.month - 1] ?? null;
  const weather = c ? { tmax: c[0], rainDays: c[1], sun: c[2], sea } : null;
  const days = p.nights + 1;
  // pranie w połowie przy dłuższych wyjazdach z małym bagażem
  const sets = Math.min(p.bag === 'checked' ? 10 : 6, days);
  const t = weather?.tmax ?? 18;
  const hot = t >= 25;
  const warm = t >= 18;
  const cold = t < 10;
  const rainy = (weather?.rainDays ?? 8) >= 9;
  const beach = sea != null && sea >= 20 && t >= 22;
  const info = COUNTRY_INFO[p.countryCode];
  const cur = COUNTRY_CURRENCY[p.countryCode] ?? 'EUR';
  const tWhy = weather ? `zwykle ${Math.round(t)}°C w dzień` : undefined;

  const docs: PackItem[] = [
    info?.doc === 'passport'
      ? { id: 'passport', text: 'Paszport (ważny co najmniej 6 miesięcy)', why: info.docNote ?? 'dowód osobisty nie wystarczy' }
      : { id: 'id', text: 'Dowód osobisty albo paszport', why: 'ważny przez cały wyjazd' },
    { id: 'boarding', text: 'Karta pokładowa w aplikacji przewoźnika (i zrzut ekranu)', why: 'Ryanair i Wizz Air: odprawa online, inaczej opłata' },
    { id: 'ehic', text: info?.ehic === false ? 'Polisa podróżna z kosztami leczenia' : 'Karta EKUZ i polisa podróżna', why: info?.ehic === false ? 'EKUZ tu nie działa' : 'EKUZ pokrywa tylko publiczną służbę zdrowia' },
    { id: 'cards', text: `Karta płatnicza bez opłat za przewalutowanie${cur !== 'EUR' && cur !== 'PLN' ? ` i trochę ${cur}` : cur === 'EUR' ? ' i trochę euro w gotówce' : ''}` },
    { id: 'reservations', text: 'Potwierdzenia noclegu i biletów offline' },
  ];
  if (p.kids) docs.push({ id: 'kids-docs', text: 'Dokumenty dzieci (każde dziecko potrzebuje własnego)' });

  const clothes: PackItem[] = [
    { id: 'underwear', text: `Bielizna i skarpetki × ${sets}`, why: sets < days ? 'z praniem w połowie wyjazdu' : undefined },
    { id: 'tops', text: `${hot ? 'Koszulki z przewiewnego materiału' : 'Koszulki'} × ${Math.max(2, Math.ceil(sets * 0.8))}`, why: tWhy },
    { id: 'bottoms', text: hot ? 'Krótkie spodenki × 2 i lekkie długie spodnie' : warm ? 'Spodnie × 2, krótkie spodenki' : 'Długie spodnie × 2' },
    { id: 'shoes', text: 'Wygodne buty do chodzenia (rozchodzone)', why: 'zwiedzanie to zwykle 15–20 tys. kroków dziennie' },
    { id: 'sleep', text: 'Coś do spania' },
  ];
  if (cold) clothes.push({ id: 'coat', text: 'Ciepła kurtka, czapka, rękawiczki', why: tWhy }, { id: 'layers', text: 'Sweter albo polar i bielizna termiczna' });
  else if (!hot) clothes.push({ id: 'jacket', text: 'Lekka kurtka albo bluza na wieczór', why: warm ? 'wieczorem chłodniej' : tWhy });
  else clothes.push({ id: 'evening', text: 'Cienka bluza na samolot i klimatyzację' });
  if (rainy) clothes.push({ id: 'rain', text: 'Kurtka przeciwdeszczowa albo składany parasol', why: `ok. ${weather?.rainDays ?? '?'} dni z deszczem w miesiącu` });
  if (hot || warm) clothes.push({ id: 'sandals', text: 'Sandały albo klapki' });
  if (beach) clothes.push({ id: 'swim', text: 'Strój kąpielowy × 2, ręcznik plażowy', why: `woda ok. ${Math.round(sea!)}°C` });
  else if (sea != null && sea >= 17 && t >= 20) clothes.push({ id: 'swim', text: 'Strój kąpielowy (dla odważnych)', why: `woda ok. ${Math.round(sea)}°C` });
  clothes.push({ id: 'church', text: 'Coś zakrywającego ramiona i kolana', why: 'do kościołów, meczetów i klasztorów' });

  const health: PackItem[] = [
    { id: 'meds', text: 'Leki, które bierzesz na stałe (w bagażu podręcznym)' },
    { id: 'firstaid', text: 'Leki przeciwbólowe, na żołądek, plastry' },
    { id: 'toiletries', text: 'Kosmetyki w małych opakowaniach (do 100 ml)' },
  ];
  if ((weather?.sun ?? 0) >= 8 || hot) health.push({ id: 'sunscreen', text: 'Krem z filtrem SPF 30–50, okulary przeciwsłoneczne, czapka', why: weather ? `ok. ${Math.round(weather.sun)} h słońca dziennie` : undefined });
  if (hot && beach) health.push({ id: 'aftersun', text: 'Coś po opalaniu i środek na komary' });
  if (cold) health.push({ id: 'lips', text: 'Pomadka ochronna i krem na mróz' });

  const tech: PackItem[] = [
    { id: 'phone', text: 'Telefon i ładowarka' },
    { id: 'powerbank', text: 'Powerbank (tylko w bagażu podręcznym, do 100 Wh)' },
    { id: 'maps', text: 'Mapy offline w telefonie (Google Maps, Mapy.com)' },
  ];
  if (info?.adapter) tech.push({ id: 'adapter', text: `Przejściówka do gniazdek (typ ${info.plugs})`, why: 'polska wtyczka nie pasuje' });
  if (info && !info.roaming) tech.push({ id: 'roaming', text: 'Pakiet internetu za granicą albo eSIM', why: 'tu nie ma roamingu jak w kraju — bywa bardzo drogo' });

  const extra: PackItem[] = [
    { id: 'bottle', text: 'Pusta butelka na wodę (napełnisz za kontrolą)' },
    { id: 'pillow', text: p.nights >= 4 ? 'Poduszka podróżna, zatyczki do uszu' : 'Zatyczki do uszu i opaska na oczy' },
    { id: 'bag', text: 'Składana torba na zakupy i pamiątki' },
  ];
  if (p.kids) extra.push({ id: 'kids', text: 'Przekąski, gry i słuchawki dla dzieci, chusteczki nawilżane' });
  if (p.nights >= 5) extra.push({ id: 'laundry', text: 'Kapsułki do prania w umywalce, sznurek' });

  const limits: string[] = [];
  if (p.bag !== 'checked') {
    limits.push('Płyny, żele i kremy w pojemnikach do 100 ml, razem w przezroczystej torebce 1 l — na większości lotnisk zasada nadal obowiązuje.');
    limits.push('Bez nożyczek z ostrzami ponad 6 cm, scyzoryków i dezodorantów w dużych opakowaniach.');
  }
  if (p.bag === 'none') limits.push('Tylko mały bagaż pod fotel (np. 40×30×20 cm u Ryanaira i Wizz Aira) — pakuj ubrania rolowane, załóż najcięższe buty i kurtkę na lot.');
  if (p.bag === 'cabin') limits.push('Walizka kabinowa zwykle do 10 kg (Ryanair, Wizz Air) — zważ ją w domu.');
  if (p.bag === 'checked') limits.push('Bagaż rejestrowany zwykle 20 kg; leki, dokumenty, elektronika i powerbank zostają w bagażu podręcznym.');
  limits.push(`Na ${n(days, 'dzień', 'dni', 'dni')} ${p.bag === 'none' ? 'spakuj się w zestawy na 3–4 dni i przepierz resztę' : 'spakuj się na tyle dni, ile pozwala bagaż, resztę przepierz'}.`);

  return {
    weather,
    groups: [
      { title: 'Dokumenty i pieniądze', items: docs },
      { title: 'Ubrania', items: clothes },
      { title: 'Zdrowie i kosmetyki', items: health },
      { title: 'Elektronika', items: tech },
      { title: 'Przydatne', items: extra },
    ],
    limits,
  };
}
