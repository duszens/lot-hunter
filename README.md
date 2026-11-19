# Lot Hunter

Wyszukiwarka okazyjnych lotów z **Katowic-Pyrzowic (KTW)** i **Krakowa-Balic (KRK)**.
Co kilka godzin pobiera ceny na każdy dzień i każdą trasę, a pokazuje tylko loty wyraźnie tańsze niż zwykle.

## Szybki start

```bash
npm install
npm run scan     # pierwsze pobranie cen (~15 s) + lista okazji w terminalu
npm run dev      # API :8787 + strona :5173 (http://localhost:5173)
```

Produkcyjnie:

```bash
npm run build && npm start   # jedna usługa na http://127.0.0.1:8787
```

Wersja statyczna na zwykłym hostingu (FTP): GitHub Actions co 2 godziny skanuje loty (co 6 godzin także hotele) i wysyła stronę na serwer.
Konfiguracja w sekcji 10 dokumentacji (`npm run build:static`, `npm run export -- --scan`).

Ustawienia: skopiuj `.env.example` do `.env` (lotniska, horyzont, interwał skanowania, token Travelpayouts).

Inne komendy: `npm run check:travelpayouts` (test tokenu), `npm test`, `npm run typecheck`.

**Pełna dokumentacja: [docs/DOKUMENTACJA.md](docs/DOKUMENTACJA.md)** (źródła danych, algorytm, API, włączenie Wizz Air i LOT, plan hoteli).

## Co wyróżnia stronę

- mapa kierunków z trasami po kole wielkim i kalendarz weekendów,
- hotele na daty lotów i ocena całego wyjazdu (lot + hotel),
- długie weekendy: ile dni wolnego za ile dni urlopu, liczba dni urlopu przy każdej okazji,
- pogoda w miesiącu wyjazdu i filtr „ciepło”,
- objazdówki: przylot do jednego miasta, powrót z innego,
- pełny koszt na osobę: osoby, bagaż, dojazd na lotnisko z Twojego miasta,
- „kupić teraz czy czekać?” z historii cen, karty udostępniania z podglądem,
- realny czas na miejscu (dni zwiedzania z godzin lotów) i sortowanie „najtaniej za dzień na miejscu”,
- temperatura morza i długość dnia (filtry „woda w morzu”, „długość dnia”, podpisy „morze” na mapie),
- budżet na osobę „wszystko w cenie” (loty, bagaż, dojazd, nocleg, wydatki na miejscu),
- poziom cen w kraju i siła złotego względem roku temu (Eurostat, Bank Światowy, NBP),
- okoliczne lotniska (Wrocław, Ostrawa, Rzeszów) z kosztem dojazdu, przycisk „Zaskocz mnie”,
- przesiadki „zrób to sam” (osobne bilety Ryanair przez Alicante, Charleroi, Bergamo) i bilety z przesiadką u przewoźnika (LOT, Lufthansa i inni, z Travelpayouts) do kierunków bez lotu bezpośredniego, z hotelami,
- podstrona „Z lotniska do miasta”: mapa ulic z dojazdami z ~190 lotnisk, czas i ceny biletów, trasa do wybranego hotelu; bilety wliczone w pełny koszt,
- „Wyczyść filtry” jednym kliknięciem.

Szczegóły w sekcji 12 dokumentacji.

## Źródła danych (darmowe)

| Źródło | Klucz | Co daje |
|---|---|---|
| Ryanair (publiczne endpointy ryanair.com) | nie | Wszystkie trasy z KTW/KRK, najtańsza cena na każdy dzień, w obie strony, ~6 mies. do przodu |
| Travelpayouts / Aviasales Data API | darmowy token | Wizz Air, LOT i inni przewoźnicy (ceny z cache Aviasales, rzadsze) |
| Open-Meteo (archiwum pogody i Marine) | nie | normy pogodowe i temperatura morza (skrypty `scripts/build-climate.mjs`, `build-sea.mjs`) |
| Eurostat, Bank Światowy | nie | poziom cen w krajach (`scripts/build-price-levels.mjs`, raz do roku) |
| NBP | nie | kursy walut dziś i rok temu (przy każdym eksporcie) |
| OpenFreeMap (dane OpenStreetMap) | nie | mapa ulic na podstronie „Z lotniska do miasta” |

Wizz Air nie udostępnia API bez ochrony antybotowej, dlatego trafia do aplikacji przez Travelpayouts.
Żeby go włączyć: załóż konto na travelpayouts.com, skopiuj token API do `TRAVELPAYOUTS_TOKEN` w `.env`
i uruchom `npm run check:travelpayouts`. Szczegóły w sekcji 4 dokumentacji.

## Jak liczona jest okazja

1. Dla każdego kierunku (np. KTW→NAP) liczona jest **typowa cena**: mediana z kalendarza cen na najbliższe miesiące
   i historii zmian cen z ostatnich 120 dni (zapisywanej przy każdym skanie).
2. Dla lotów tam i z powrotem składane są wszystkie kombinacje wylot + powrót w zadanym zakresie nocy,
   także z powrotem na drugie lotnisko (wylot z KTW, powrót do KRK i odwrotnie).
   Typowa cena wyjazdu to mediana najlepszych kombinacji na trasie.
3. Okazja = termin tańszy od typowej ceny o co najmniej ustawiony próg (domyślnie 25%)
   lub należący do 3% najtańszych terminów na trasie.
4. Wynik 0–100 łączy wielkość rabatu (70%) i pozycję wśród terminów na trasie (30%).
   Na trasę przypada maks. kilka terminów, oddalonych od siebie o co najmniej 6 dni.

## API

- `GET /api/meta` — lotniska, kierunki, kraje, stan skanu
- `GET /api/deals?origins=KTW,KRK&tripType=return&minNights=2&maxNights=7&dateFrom=&dateTo=&countries=it,es&maxPrice=&weekendOnly=1&mixAirports=1&minDiscount=25&sort=score|price|date|discount`
- `GET /api/routes/:origin/:dest?back=KRK` — kalendarz cen trasy w obie strony
- `POST /api/scan` — uruchom skanowanie (status: `GET /api/scan`)

## Hotele

Każda okazja tam i z powrotem ma **termin pobytu dopasowany do lotów** (zameldowanie w dniu przylotu,
wymeldowanie w dniu lotu powrotnego). Skan pobiera ceny 3 dobrze ocenianych hoteli na ten termin
z Xotelo (Booking.com, Agoda, Trip.com; darmowe, bez klucza), a strona pokazuje koszt wyjazdu z hotelem
na osobę oraz **ocenę całego wyjazdu** (lot + hotel względem typowego kosztu wyjazdu do tego miasta).
Szczegóły w sekcji 11 dokumentacji.

## Struktura

```
shared/                 silnik okazji i format danych — wspólne dla serwera i przeglądarki
server/src/
  index.ts              serwer Fastify, API, serwowanie strony
  export-static.ts      npm run export: dane dla wersji statycznej
  scanner.ts            orkiestracja skanów + harmonogram
  deals.ts              silnik okazji (typowa cena, kombinacje, wynik)
  db.ts                 SQLite (node:sqlite): kalendarze cen, historia, lotniska
  providers/ryanair.ts  źródło Ryanair
  providers/travelpayouts.ts  źródło Aviasales (opcjonalne)
  hotels/index.ts       okno pobytu, linki do hoteli, interfejs pod API hoteli
  cli.ts                npm run scan
web/src/                React + Tailwind (mapa kierunków, filtry, lista okazji, hotele, kalendarz cen)
```

Wymaga Node.js ≥ 23.6 (TypeScript uruchamiany natywnie, wbudowany SQLite).
