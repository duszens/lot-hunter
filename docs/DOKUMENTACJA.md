# Lot Hunter — dokumentacja

Stan na: 20 listopada 2026 r. (wersja 0.1.0)

## 1. Podsumowanie

Lot Hunter to wyszukiwarka **okazyjnych lotów z Katowic-Pyrzowic (KTW) i Krakowa-Balic (KRK)**.
Działa na darmowych źródłach danych. Pokazuje tylko loty wyraźnie tańsze niż zwykle na danej trasie,
a nie wszystkie możliwe połączenia.

Co jest gotowe:

- **Pobieranie cen**: najtańsza cena na każdy dzień i każdą trasę, w obie strony, na 6 miesięcy do przodu.
  Pierwszy skan: 19 958 cen na 228 kierunkach (26 tras z KTW, 88 z KRK) w ok. 13 sekund.
- **Silnik okazji**: liczy typową cenę każdej trasy, składa wylot z powrotem
  (także wylot z KTW i powrót do KRK, i odwrotnie) i ocenia każdą kombinację w skali 0–100.
- **Strona internetowa** (React + Tailwind) w ciemnym motywie: mapa kierunków z okazjami, filtry,
  lista okazji z kalendarzem cen trasy, widok na telefon.
- **Automatyczne odświeżanie**: loty co 2 godziny, ceny hoteli co 6 godzin; historia zmian cen w bazie SQLite.
- **Przygotowanie pod hotele**: każda okazja ma terminy noclegu dopasowane do godzin lotów
  i linki do Booking.com oraz Airbnb z tymi datami.
- **Wizz Air, LOT i inni przewoźnicy** przez Travelpayouts. Kod jest gotowy i przetestowany na symulacji API,
  do uruchomienia potrzebny jest darmowy token (sekcja 4).

## 2. Uruchomienie

Wymagany Node.js w wersji 23.6 lub nowszej (TypeScript uruchamiany natywnie, wbudowany SQLite).

```bash
npm install
npm run scan                  # pobiera ceny i wypisuje najlepsze okazje w terminalu
npm run dev                   # tryb roboczy: strona http://localhost:5173, API :8787
npm run build && npm start    # tryb produkcyjny: wszystko pod http://127.0.0.1:8787
```

Pozostałe komendy:

| Komenda | Co robi |
|---|---|
| `npm run scan -- --deals-only` | tylko wypisuje okazje z bazy, bez pobierania cen |
| `npm run scan -- --oneway` | okazje w jedną stronę |
| `npm run check:travelpayouts` | sprawdza token Travelpayouts i pokazuje przykładowe ceny (np. `-- KRK`) |
| `npm test` | testy (dostawca Travelpayouts na symulowanym API) |
| `npm run typecheck` | sprawdzenie typów backendu i frontendu |

### Konfiguracja (`.env`)

Skopiuj `.env.example` do `.env`. Wszystkie pola są opcjonalne.

| Zmienna | Domyślnie | Znaczenie |
|---|---|---|
| `PORT`, `HOST` | `8787`, `127.0.0.1` | adres serwera |
| `ORIGINS` | `KTW,KRK,WRO,OSR,RZE` | wszystkie skanowane lotniska wylotu (kody IATA) |
| `HUBS` | `ALC,CRL,BGY` | lotniska przesiadkowe dla „Z przesiadką” (puste = wyłączone) |
| `HOME_ORIGINS` | `KTW,KRK` | główne lotniska: domyślne na stronie, dla nich hotele i karty udostępniania |
| `HORIZON_DAYS` | `180` | jak daleko w przód szukać lotów |
| `SCAN_INTERVAL_HOURS` | `6` | co ile godzin odświeżać ceny |
| `TRAVELPAYOUTS_TOKEN` | puste | token Travelpayouts (Wizz Air, LOT i inni) |
| `DB_PATH` | `data/lot-hunter.db` | plik bazy danych |

## 3. Źródła danych

Sprawdzone 18 listopada 2026 r. zapytaniami z tej maszyny.

| Źródło | Klucz | Stan | Co daje |
|---|---|---|---|
| **Ryanair** (publiczne endpointy ryanair.com) | nie | działa | lista tras i najtańsza cena na każdy dzień, w obie strony |
| **Travelpayouts / Aviasales Data API** | darmowy token | kod gotowy, czeka na token | Wizz Air, LOT, easyJet i inni, ceny z cache wyszukiwań Aviasales |
| Wizz Air bezpośrednio | — | niedostępne | API `be.wizzair.com` ma ochronę antybotową, zapytania zwracają 404 |
| Amadeus Self-Service | — | odrzucone | program dla deweloperów jest wygaszany |
| Kiwi Tequila | — | odrzucone | zamknięte dla nowych kont |

### Ryanair

- Trasy: `GET https://www.ryanair.com/api/views/locate/searchWidget/routes/pl/airport/{IATA}`
  (polskie nazwy miast i krajów, współrzędne, strefa czasowa).
- Kalendarz cen: `GET https://www.ryanair.com/api/farfnd/v4/oneWayFares/{Z}/{DO}/cheapestPerDay?outboundDateFrom=…&outboundDateTo=…&currency=PLN`
  zwraca najtańszy lot na każdy dzień z godzinami wylotu i przylotu. Zakres można podać na kilka miesięcy,
  skaner pobiera po 92 dni.
- Bez limitów przy 4 równoległych zapytaniach. Przy błędach 429/5xx kod ponawia zapytanie z rosnącym odstępem.
- Ryzyko: to nieoficjalne endpointy strony ryanair.com i mogą się zmienić bez ostrzeżenia.
  Kod jest w jednym pliku: `server/src/providers/ryanair.ts`.

### Travelpayouts (Wizz Air, LOT i inni)

- Endpoint: `GET https://api.travelpayouts.com/aviasales/v3/prices_for_dates`
  z parametrami `origin` / `destination`, `departure_at=RRRR-MM`, `one_way=true`, `direct=true`,
  `currency=pln`, `market=pl`, `limit=1000`, `page`. Token jest wysyłany w nagłówku `X-Access-Token`
  i w parametrze `token` (oba sposoby są w oficjalnej dokumentacji).
- Bez tokenu API zwraca `401 Unauthorized`. Bez tokenu działają tylko pliki referencyjne
  (`/data/en/airports.json`, `/data/en/cities.json`), z których pobierane są nazwy lotnisk i miast.
- Dane pochodzą z cache wyszukiwań użytkowników Aviasales. Są rzadsze niż kalendarz Ryanair:
  nie każdy dzień ma cenę, a mało popularne trasy mogą nie mieć jej wcale.
- Według danych referencyjnych Travelpayouts z Katowic latają głównie Wizz Air (m.in. Barcelona, Bergamo,
  Beauvais, Kolonia, Dortmund, Eindhoven, Luton, Liverpool, Malmö, Sztokholm-Skavsta),
  a LOT lata z Katowic i Krakowa m.in. do Warszawy, Monachium i Frankfurtu.
  Ten plik jest częściowo nieaktualny (zawiera np. nieistniejące linie), dlatego skaner nie opiera na nim listy tras.
  Trasy wynikają z faktycznie zwróconych cen.

**Czego nie dało się potwierdzić bez tokenu**: oficjalna dokumentacja wersji v3 blokuje automatyczny dostęp (403).
Nie wiadomo więc na pewno, czy API przyjmuje zapytanie tylko z lotniskiem docelowym
(potrzebne do pobrania lotów powrotnych jednym zapytaniem). Kod obsługuje oba przypadki:

1. Wyloty: jedno zapytanie na lotnisko i miesiąc (`origin=KTW&departure_at=2026-12`).
2. Powroty: najpierw próba `destination=KTW&departure_at=…`. Jeśli API ją odrzuci,
   skaner sam przełącza się na zapytania trasa po trasie (`origin=LTN&destination=KTW`)
   dla każdego kierunku znalezionego w kroku 1.

Oba warianty i odrzucony token są pokryte testami w `server/test/travelpayouts.test.ts`.

## 4. Włączenie Wizz Air i LOT: kroki do wykonania

Token jest przypisany do konta, więc konto trzeba założyć samodzielnie (ok. 2 minuty, za darmo).

1. Załóż konto na https://www.travelpayouts.com.
2. Skopiuj token API ze strony https://www.travelpayouts.com/programs/100/tools/api
   (w panelu: Tools → API, sekcja z tokenem dostępu do danych).
3. Wpisz go do pliku `.env` w katalogu projektu:
   ```
   TRAVELPAYOUTS_TOKEN=tu_wklej_token
   ```
4. Sprawdź połączenie:
   ```bash
   npm run check:travelpayouts        # Katowice
   npm run check:travelpayouts -- KRK # Kraków
   ```
   Komenda pokaże, czy token działa, jacy przewoźnicy są w wynikach, przykładowe ceny
   oraz którym sposobem będą pobierane loty powrotne.
5. Pobierz ceny: `npm run scan` (albo przycisk „Sprawdź ceny” na stronie, albo poczekaj na automatyczne odświeżenie).
   Stan każdego źródła widać w stopce strony („Źródła cen”).

Jak dane się łączą: dla każdej trasy i dnia brany jest najtańszy lot spośród wszystkich źródeł.
Jeśli wylot i powrót to Ryanair na tej samej trasie, przycisk rezerwacji otwiera od razu oba loty.
W pozostałych przypadkach są dwa osobne przyciski (wylot i powrót), a lot z Travelpayouts prowadzi do wyników Aviasales.

## 5. Jak wykrywane są okazje

Kod: `server/src/deals.ts`.

1. **Kalendarz cen**: dla każdego kierunku (np. KTW→NAP) i dnia brany jest najtańszy lot ze wszystkich źródeł.
2. **Typowa cena w jedną stronę**: mediana wszystkich znanych cen kierunku, czyli bieżącego kalendarza
   i historii zmian z ostatnich 120 dni. Kierunek musi mieć co najmniej 8 cen, inaczej jest pomijany
   (za mało danych, żeby ocenić, co jest tanie).
3. **Wylot z powrotem**: dla każdego dnia wylotu szukana jest najlepsza data powrotu w zadanym zakresie nocy,
   także z powrotem na drugie lotnisko. Typowa cena wyjazdu to mediana najlepszych kombinacji na trasie,
   ale nie więcej niż suma typowych cen w obie strony.
4. **Rabat** = 1 − cena / typowa cena.
5. **Okazja**, jeśli rabat jest nie mniejszy niż próg (domyślnie 25%, ustawiany w filtrach)
   albo termin należy do 3% najtańszych na trasie i ma przynajmniej 60% progu rabatu.
6. **Wynik 0–100**: 70% wagi to rabat (pełna punktacja od 70% rabatu), 30% to pozycja wśród terminów na trasie.
7. **Oznaczenia**: „Wyjątkowa okazja” od 60% rabatu, „Świetna cena” od 45%, „Dobra cena” poniżej.
8. **Różnorodność**: maksymalnie 3 terminy na trasę, oddalone od siebie o co najmniej 6 dni.

Przykład z pierwszego skanu: Kraków → Neapol 5 grudnia, powrót do Katowic 10 grudnia, razem 141 zł
przy typowej cenie 365 zł (61% taniej).

Historia cen: przy każdym skanie do tabeli `fare_history` trafiają tylko zmienione ceny.
Z każdym kolejnym skanem typowa cena opiera się na większej liczbie danych.
Gdy cena terminu spadła od poprzedniego skanu, przy okazji pojawia się informacja „Potaniało o X zł”.

## 6. Strona internetowa

Kod: `web/src/`. React 19, Vite 8, Tailwind 4. Fonty lokalne (bez Google Fonts):
Sofia Sans Semi Condensed (tekst) i Azeret Mono (etykiety mapy, kody lotnisk). Oba mają polskie znaki.

**Motyw: nocny kokpit.** Ciemny granatowo-grafitowy panel (nie czerń). Kolory jak na wyświetlaczu nawigacyjnym pilota,
każdy z jednym znaczeniem:

| Kolor | Znaczenie |
|---|---|
| cyjan `#5ad2e6` | kierunki z okazjami, elementy klikalne, główny przycisk |
| purpura `#f25cd0` | tylko wybrana trasa (jak aktywna trasa w kokpicie) |
| zieleń `#63db95` | rabat względem typowej ceny |
| bursztyn `#f5b547` | spadek ceny od poprzedniego sprawdzenia, ostrzeżenia |

Tokeny kolorów są w `web/src/index.css`. Strona ma tylko ciemny motyw.

**Układ** (desktop: dwie kolumny, telefon: jedna pod drugą):

- **Mapa kierunków** (`components/RouteMap.tsx`), po lewej i przyklejona przy przewijaniu. Ciemna mapa
  nawigacyjna: kontury krajów z Natural Earth 1:50m (plik `web/src/assets/basemap.json` generuje
  `node web/scripts/build-basemap.mjs`), rzut stożkowy konforemny dopasowany do lotnisk, Polska wyróżniona.
  Nie korzysta z zewnętrznych kafelków map, działa bez dodatkowych serwerów.
  Punkty z okazjami są cyjanowe (im większy punkt, tym większy rabat) i podpisane ceną;
  puste kółka to kierunki bez okazji przy obecnych filtrach. Najechanie pokazuje miasto, nazwę lotniska,
  kod IATA, kraj, odległość od KTW/KRK, cenę i koszt wyjazdu z hotelem. Kliknięcie otwiera najlepszą
  okazję i rysuje purpurową trasę po kole wielkim (powrót na drugie lotnisko linią przerywaną).
  Kółko myszy, dwuklik i przyciski +/− przybliżają, przeciąganie przesuwa; na telefonie przesuwanie
  działa po przybliżeniu (bez przybliżenia gest przewija stronę). Punkty działają z klawiatury (Tab i Enter).
- **Animacja**: tylko jedna, przy pierwszym wczytaniu: punkty zapalają się od najbliższych do najdalszych.
  Wyłączona przy systemowym ustawieniu „ogranicz ruch”.
- **Lista okazji** po prawej. Każdy wiersz pokazuje rabat, miasto, daty, liczbę nocy, lotnisko i cenę oraz typową cenę.
  Najechanie na wiersz podświetla punkt na mapie. Po rozwinięciu widać godziny lotów,
  kalendarz cen w obie strony (słupek to najtańszy lot dnia, purpurowy to termin okazji, linia przerywana to typowa cena),
  hotele na termin pobytu z cenami (sekcja 11) oraz przyciski rezerwacji. Wiersz pokazuje też koszt wyjazdu
  z hotelem na osobę, a sortowanie „najtaniej z hotelem” układa okazje według niego.
- **Filtry**: lotnisko (w górnym pasku), rodzaj podróży, liczba nocy, miesiąc, weekendy,
  a w „Więcej”: kraj, maksymalna cena, próg rabatu, powrót na drugie lotnisko.
  Filtry zapisują się w adresie strony, więc link można komuś wysłać.

## 7. API serwera

| Metoda i adres | Opis |
|---|---|
| `GET /api/meta` | lotniska, kierunki, kraje, źródła i ich stan, ostatni skan |
| `GET /api/deals` | lista okazji (parametry niżej) |
| `GET /api/routes/:z/:do?back=KRK` | kalendarz cen trasy w obie strony z typowymi cenami |
| `GET /api/scan` | stan skanowania |
| `POST /api/scan` | uruchamia skanowanie (409, jeśli już trwa) |

Parametry `/api/deals`: `origins=KTW,KRK`, `tripType=return|oneway`, `minNights`, `maxNights`,
`dateFrom`, `dateTo` (RRRR-MM-DD), `countries=it,es`, `dest=NAP`, `maxPrice`, `weekendOnly=1`,
`mixAirports=0|1`, `minDiscount` (w procentach), `perRoute`, `sort=score|price|date|discount`, `limit`.

## 8. Baza danych

SQLite w pliku `data/lot-hunter.db` (wbudowany moduł `node:sqlite`, bez instalowania niczego dodatkowo).

| Tabela | Zawartość |
|---|---|
| `airports` | lotniska: nazwa, miasto, kraj, współrzędne (nazwy z Ryanair mają pierwszeństwo, bo są po polsku) |
| `fares` | bieżący kalendarz: źródło, trasa, dzień, godziny, cena, poprzednia cena, przewoźnik, link |
| `fare_history` | zmiany cen w czasie (przechowywane rok) |
| `scans` | dziennik skanów |

Przeszłe loty są usuwane po każdym skanie. Trasy, których źródło już nie zwraca, też są usuwane.

## 9. Struktura projektu

```
shared/                         kod wspólny dla serwera i przeglądarki (bez Node)
  engine.ts                     silnik okazji (typowa cena, kombinacje, wynik)
  static-data.ts                format pliku danych wersji statycznej
  links.ts                      linki rezerwacji, terminy noclegu, linki do hoteli
  dates.ts                      daty
  onsite.ts, sun.ts             czas na miejscu, strefy czasowe, wschód i zachód słońca
  climate.ts, sea.ts            normy pogodowe i temperatura morza (generowane skryptami)
  price-levels.ts, currency.ts  poziom cen w krajach (generowany), waluty krajów
  trip.ts, holidays.ts, hotels.ts  koszt wyjazdu, święta i urlop, ceny hoteli
server/src/
  index.ts                      serwer Fastify: API i serwowanie strony
  scanner.ts                    skanowanie wszystkich źródeł, harmonogram, kolejka zapytań
  deals.ts                      wczytanie danych z bazy do silnika okazji
  meta.ts                       lotniska, kierunki, stan źródeł (API i eksport)
  fx.ts                         kursy walut z NBP (dziś i rok temu)
  export-static.ts              npm run export: plik danych dla wersji statycznej
  db.ts                         schemat i zapis bazy
  providers/ryanair.ts          źródło Ryanair
  providers/travelpayouts.ts    źródło Travelpayouts (Wizz Air, LOT i inni)
  providers/types.ts            wspólny interfejs źródeł
  hotels/index.ts               terminy noclegu, linki do hoteli, interfejs pod API hoteli
  cli.ts                        npm run scan
  check-travelpayouts.ts        npm run check:travelpayouts
server/test/                    testy
web/src/
  App.tsx                       układ strony, stan filtrów, odświeżanie
  components/RouteMap.tsx       mapa kierunków (SVG, d3-geo)
  components/Filters.tsx        filtry
  components/DealRow.tsx        wiersz okazji i szczegóły
  components/PriceChart.tsx     kalendarz cen (wykres słupkowy)
  lib/api.ts, lib/format.ts     komunikacja z API, formatowanie po polsku
scripts/build-*.mjs             dane statyczne: klimat, morze, poziom cen (uruchamiane ręcznie)
docs/DOKUMENTACJA.md            ten plik
.github/workflows/deploy.yml    skan i publikacja na FTP (loty co 2 h, hotele co 6 h)
```

Nowe źródło lotów: plik w `server/src/providers/` implementujący `FlightProvider`
(`id`, `label`, `enabled()`, `scan(ctx)`) i dopisanie go do tablicy `providers` w `scanner.ts`.

## 10. Publikacja: wersja statyczna na zwykłym hostingu (FTP)

Hosting współdzielony (np. seohost) nie uruchomi serwera Node, więc strona działa tam w wersji statycznej:

- **GitHub Actions** (`.github/workflows/deploy.yml`) co 2 godziny skanuje loty, a co 6 godzin (00, 06, 12, 18 UTC)
  także ceny hoteli (ok. 4 min dłużej). Zużycie ok. 1200 z 2000 darmowych minut miesięcznie
  dla repozytorium prywatnego; repozytorium publiczne ma minuty bez limitu, wtedy loty mogłyby iść co godzinę.
  Harmonogram GitHuba bywa opóźniony o kilkanaście minut. Pełny skan rusza też po każdym pushu na `main`
  i ręcznie: Actions → „Skan i publikacja” → Run workflow) skanuje ceny, buduje stronę
  i wysyła ją przez FTP.
- Dane trafiają do jednego pliku `data/lot-hunter.json` (~1,7 MB, ~0,3 MB po kompresji).
  Przeglądarka liczy okazje tym samym silnikiem co serwer (`shared/engine.ts`), więc filtry działają bez zmian.
- Baza z historią cen przechodzi między uruchomieniami przez cache GitHub Actions.
  Gdy cache wygaśnie (7 dni bez uruchomień), typowa cena przez kilka dni opiera się tylko na kalendarzu.
- Jeśli Ryanair nie zwróci danych, zadanie kończy się błędem i nic nie jest wysyłane
  (na stronie zostają poprzednie ceny, GitHub wysyła e-mail o błędzie).
- `.htaccess` włącza kompresję i ustawia cache (dane i `index.html` zawsze świeże).
- Wysyłka nie usuwa niczego na serwerze. Stare pliki `assets/*` z poprzednich wersji można czasem skasować ręcznie.

Sekrety repozytorium (Settings → Secrets and variables → Actions → New repository secret):

| Sekret | Przykład |
|---|---|
| `FTP_SERVER` | `s123.seohost.pl` (host z panelu, zakładka FTP) |
| `FTP_USERNAME` | login konta FTP |
| `FTP_PASSWORD` | hasło konta FTP |
| `FTP_DIR` | `domains/twojadomena.pl/public_html`: katalog strony **względem katalogu startowego FTP, bez `/` na początku** (konto FTP na seohost jest zamknięte w katalogu domowym, więc `/home/...` nie zadziała) |
| `TRAVELPAYOUTS_TOKEN` | opcjonalnie, włącza Wizz Air i LOT |

Zmienna repozytorium `SITE_URL` (zakładka Variables, domyślnie `https://lot-hunter.xyz`): po wysyłce automat
pobiera z niej `data/lot-hunter.json` i kończy się błędem, jeśli strona nie pokazuje nowych danych
(np. przy złym `FTP_DIR`).

Lokalnie wersję statyczną buduje się tak:

```bash
npm run build:static          # strona w trybie statycznym → web/dist
npm run export -- --scan      # skan + web/dist/data/lot-hunter.json
```

## 11. Hotele dopasowane do lotów

**Termin pobytu** wynika z godzin lotów: zameldowanie w dniu przylotu, wymeldowanie w dniu lotu powrotnego
(`shared/links.ts`).

**Źródło cen: Xotelo** (`data.xotelo.com`, darmowe, bez klucza). Podaje listę hoteli w mieście (TripAdvisor)
i najniższą cenę za noc na konkretny termin z Booking.com, Agoda, Trip.com i innych serwisów (w EUR,
przeliczamy po kursie średnim NBP). Hotellook (Travelpayouts) zamknięto w październiku 2025,
a inne API hoteli wymagają kont partnerskich albo są płatne.

**Jak to działa** (`server/src/hotels/xotelo.ts`, wywoływane na końcu każdego skanu):

1. Lotnisko → miasto w TripAdvisorze: tabela `shared/hotel-geo.ts` (106 kierunków, każdy sprawdzony:
   hotele z listy leżą przy lotnisku i w mieście kierunku, np. TSF → Wenecja, SNN → Limerick).
   Nowy kierunek bez wpisu dostaje tylko linki do wyszukiwarek — wpis trzeba dodać ręcznie.
2. Dla miasta wybierane są 3 hotele/B&B/pensjonaty z oceną ≥ 4,2 i ≥ 150 opiniami
   (kolejność Xotelo „best value”). Lista odświeża się co 7 dni.
3. Terminy pobytu bierzemy z najlepszych okazji (domyślne filtry strony, potem weekendy i każde lotnisko osobno)
   i pobieramy ceny tych hoteli. Ceny są ważne 20 godzin, więc kolejne skany pobierają głównie nowe terminy.
4. Limit 400 zapytań na skan (`HOTEL_MAX_CALLS`), 6 równoległych (Xotelo odpowiada w 3–8 s).
   Przy serii błędów krok hoteli się kończy, a skan lotów i publikacja idą dalej.

**Ocena łączna lot + hotel** (`packageScore` w `shared/hotels.ts`):

- typowy koszt wyjazdu na osobę = typowa cena lotów tam i z powrotem + typowa cena noclegu w mieście
  × liczba nocy / 2 (pokój 2-os.); typowy nocleg to mediana ceny najtańszego z wybranych hoteli
  ze wszystkich terminów, dla których mamy ceny,
- rabat wyjazdu = 1 − (lot + pół pokoju) / typowy koszt; wynik 0–100 = 75% rabat (pełna skala przy 50%)
  + 25% pozycja terminu lotu wśród terminów trasy,
- ocena pojawia się, gdy miasto ma ceny z co najmniej 5 terminów z 2 różnych miesięcy
  (żeby np. same grudniowe ceny nie zawyżały „typowej”); pokrycie rośnie z każdym skanem,
- tani lot w drogim dla hoteli terminie (święta, wydarzenia) dostaje niską ocenę wyjazdu albo
  ostrzeżenie „drożej niż zwykle”; sortowanie „najlepsze z hotelem” układa okazje według tej oceny.

**Na stronie**: przy okazji widać ceny hoteli na ten termin (za pobyt i za noc, najtańszy serwis),
link do hotelu w Booking.com z datami, ile sprawdzonych hoteli nie ma wolnych pokoi, oraz
**koszt wyjazdu na osobę** = lot + połowa ceny pokoju 2-os. Gdy dla terminu nie ma jeszcze cen,
strona pokazuje szacunek „ok.” z mediany cen w tym mieście z innych terminów.

Ograniczenia: ceny bez opłat miejskich; Xotelo jest serwisem nieoficjalnym i może zmienić API
(objaw w logu skanu: `✖ Hotele`).

## 12. Planowanie wyjazdu

Wszystko liczone w przeglądarce tym samym silnikiem (`shared/`), bez dodatkowych serwerów.

**Długie weekendy i dni urlopu** (`shared/holidays.ts`): polskie dni ustawowo wolne (z Wielkanocą liczoną
algorytmem, Wigilia od 2025). Dla każdego święta: najdłuższy ciąg dni wolnych bez urlopu i warianty z 1–4 dniami
urlopu, jeśli każdy dzień urlopu daje co najmniej 1,5 dnia wolnego więcej (np. majówka 2027: 1–9 maja za 4 dni).
Wybranie okresu pokazuje wyjazdy z wylotem w pierwszy dzień wolny lub dzień wcześniej i powrotem w ostatni
lub przedostatni — wszystkie ceny, najtańsze na górze. Każda okazja ma liczbę dni poza domem i dni urlopu
(dzień wylotu się nie liczy, jeśli samolot startuje o 17:00 lub później). Filtr „Dni urlopu” w „Więcej”.

**Pogoda** (`shared/climate.ts`, generuje `scripts/build-climate.mjs`): średnia temperatura maksymalna i liczba dni
z deszczem w każdym miesiącu, z archiwum Open-Meteo 2020–2024. Filtr „ciepło, od 15/20/25°C”, podpisy na mapie
„pogoda” (średnia w wybranym miesiącu). Nowy kierunek: uruchom skrypt ponownie (pobiera tylko brakujące).

**Objazdówka** (rodzaj podróży): przylot do jednego miasta, powrót z innego, 60–700 km dalej
(np. Shannon → Belfast). Na mapie odcinek lądowy kropkami. Bez cen hoteli (noclegi w dwóch miastach).

**Twój wyjazd** (`shared/trip.ts`, zapamiętywane w przeglądarce): liczba osób (pokoje 2-os.), bagaż
(orientacyjnie 70 zł walizka kabinowa, 150 zł rejestrowany — za lot) i miasto, z którego jedziesz na lotnisko
(szacunek komunikacji: ok. 15 zł + 0,3 zł/km drogi, albo własne kwoty). Koszt dojazdu wpływa na wybór
lotniska powrotu. Sortowanie „najniższy koszt całkowity”.

**Kupić teraz czy czekać?** Z historii skanów każdego lotu: najniższa widziana cena i data pierwszej obserwacji.
Jeśli loty były tańsze — informacja ile; blisko wylotu (≤ 21 dni) — ostrzeżenie, że ceny zwykle rosną;
inaczej „najniższa cena, odkąd obserwujemy”. Bez przewidywania przyszłości.

**Kalendarz weekendów** (widok „Weekendy”): kierunki × 16 kolejnych weekendów, w komórce najtańszy wyjazd
(wylot czw–sob, powrót nd–pn), zielone tło = taniej niż zwykle, bursztynowe daty = weekendy ze świętem.

**Udostępnianie**: przycisk „Udostępnij” (systemowe menu albo kopiowanie linku `?okazja=<id>`).
Dla 35 najlepszych okazji eksport tworzy `o/<id>.html` z obrazkiem `o/<id>.png` (mapa z trasą, cena, rabat;
`server/src/share.ts`, resvg), więc link na Facebooku/Messengerze ma podgląd; strona główna ma `og.png`.
Adres strony w kartach: zmienna `SITE_URL` (domyślnie https://lot-hunter.xyz).

## 13. Na miejscu: czas, morze, ceny, budżet

**Realny czas na miejscu** (`shared/onsite.ts`): od wyjścia z lotniska (godzinę po przylocie) do wyjazdu na lotnisko
(dwie godziny przed odlotem). „Dzień zwiedzania” to 14 godzin między 8:00 a 22:00, więc przylot w czwartek o 22:30
i odlot w sobotę o 13:05 to 1,2 dnia, a nie „2 noce”. Godziny są lokalne; gdy dostawca podaje tylko wylot
(Travelpayouts), przylot szacujemy z odległości (35 min + 800 km/h) i stref czasowych lotnisk — oznaczone „ok.”.
Sortowanie „najtaniej za dzień na miejscu” = pełny koszt na osobę / dni zwiedzania.

**Morze i światło dnia**: `shared/sea.ts` (generuje `scripts/build-sea.mjs`) — średnia temperatura wody w każdym
miesiącu z Open-Meteo Marine. Model morski nie ma danych nad lądem: sprawdzamy punkt lotniska i 8 punktów ok. 15 km
dookoła; brak danych = miasto nie leży nad morzem (null). Długość dnia i zachód słońca liczone wzorami NOAA
(`shared/sun.ts`) dla środka pobytu. Filtry „Woda w morzu” (od 18/21/24°C) i „Długość dnia” (od 9–12 h), podpisy
„morze” na mapie. Open-Meteo ma dzienny limit zapytań — przy błędzie 429 skrypt przerywa; uruchom go ponownie później
(pobiera tylko brakujące).

**Ceny na miejscu i siła złotego**: `shared/price-levels.ts` (generuje `scripts/build-price-levels.mjs`, raz do roku) —
poziom cen konsumpcyjnych względem Polski: Eurostat (prc_ppp_ind, A01) dla Europy, Bank Światowy (PPP konsumpcji
prywatnej / kurs) dla pozostałych. Kursy walut: `server/src/fx.ts` przy każdym eksporcie pobiera z NBP tabele A i B
dziś i rok temu (`meta.fx`); waluty krajów w `shared/currency.ts`. Przy okazji: „ceny ok. 30% niższe niż w Polsce”,
kurs i „złoty mocniejszy o 9% niż rok temu”; w wierszu znak „tanio na miejscu” (poziom cen ≤ 0,85 albo złoty
mocniejszy o ≥ 5%).

**Wydatki na miejscu** („Twój wyjazd”): kwota dzienna, która wystarczyłaby w Polsce (100/200/350 zł), × dni poza
domem × poziom cen w kraju. Wchodzi do pełnego kosztu.

**Budżet na osobę**: pokazuje wyjazdy, których pełny koszt (loty, bagaż, dojazd, nocleg, wydatki) mieści się
w kwocie — wszystkie terminy, bez progu rabatu, sortowanie po koszcie całkowitym. Wyjazdy bez ceny noclegu są
pomijane (nie da się sprawdzić budżetu), poza objazdówkami.

**Okoliczne lotniska** (`ORIGINS` / `HOME_ORIGINS`): Wrocław, Ostrawa i Rzeszów są skanowane, ale na stronie
domyślnie wyłączone („Więcej” → „Też z okolicznych lotnisk”). Dojazd do nich zawsze wchodzi do kosztu — z miasta
z „Twój wyjazd”, a bez wybranego miasta z Katowic — więc powrót na dalekie lotnisko nie wygląda na darmowy.
Szacunek dojazdu: pierwsze 60 km 55 km/h, dalej 90 km/h. Hotele i karty udostępniania liczone tylko dla KTW i KRK.

**Zaskocz mnie**: losuje okazję z bieżącej listy (waga = ocena²), otwiera ją i pokazuje powody: rabat, pogoda,
woda, dni zwiedzania, urlop, ceny na miejscu.

### Przesiadki „zrób to sam” (rodzaj podróży „Z przesiadką”)

Kierunki bez lotu bezpośredniego z naszych lotnisk, osiągalne dwoma osobnymi biletami Ryanair z przesiadką
w Alicante, Charleroi lub Bergamo (`HUBS`, domyślnie `ALC,CRL,BGY`).

**Dlaczego te źródła i lotniska.** Sprawdzone darmowe opcje: Kiwi Tequila (zamknięte dla nowych kont),
Amadeus Self-Service (wygaszany, limit ok. 2000 zapytań/mies.), Skyscanner (tylko partnerzy), Travelpayouts
(ma bilety z przesiadką, ale to połączenia sprzedawane przez linie, z pamięci podręcznej i rzadkie). Jedyne darmowe
i pełne źródło do składania przesiadek samemu to te same publiczne kalendarze Ryanair, z których korzysta strona.
Lotniska przesiadkowe wybrane tak, żeby dawały najwięcej nowych kierunków i leżały w strefie Schengen: Londyn
Stansted dawałby więcej, ale przesiadka na osobnych biletach oznacza tam kontrolę graniczną i od 2025 r. brytyjską
ETA dla obywateli UE.

**Koszt i limity.** Dostawca `ryanair-hubs` (`server/src/providers/ryanair.ts`) pobiera kalendarze
hub ↔ kierunek tylko dla kierunków bez lotu bezpośredniego: ok. 240 kalendarzy, ok. 20 s, tylko w pełnym skanie
co 6 h (`SKIP_HUBS=1` w pozostałych), więc zużycie GitHub Actions rośnie o kilka minut miesięcznie. Ceny tego
dostawcy nie są kasowane przez częstszy skan zwykłych tras (osobny `provider`). Odcinki trafiają do osobnego pliku
`data/hubs.json` (ok. 200 KB po kompresji), pobieranego dopiero po wybraniu „Z przesiadką” — główny plik się nie
zmienia.

**Składanie** (`shared/connections.ts`): dla każdego dnia najtańsza kombinacja nasz lot → hub → kierunek
(i z powrotem), z czasem na przesiadkę 3–23 h (każda godzina ponad 4 h „kosztuje” 10 zł przy wyborze, więc krótsza
przesiadka wygrywa przy podobnej cenie). Odrzucane: objazd dłuższy niż 1,35 × lot bezpośredni (Katowice →
Alicante → Hamburg), lotniska w Polsce i miasta, do których mamy lot bezpośredni (np. inne lotnisko Londynu).
Typowa cena = suma typowych cen obu odcinków. Wynik idzie do tego samego silnika co zwykłe wyjazdy (rabat, ocena,
czas na miejscu, pogoda, budżet). W szczegółach: oba odcinki z czasem przesiadki (na bursztynowo nocne i ponad 8 h),
ostrzeżenie o osobnych biletach i cztery przyciski rezerwacji.

Ograniczenie: znamy tylko najtańszy lot dnia na każdym odcinku, więc przesiadki bywają długie — inny lot tego
samego dnia (droższy) mógłby dać krótszą.

### Bilety z przesiadką u przewoźnika (Travelpayouts, dostawca `tp-conn`) — WYŁĄCZONE

**Stan (2026-11-19): wyłączone.** Pierwsze skany dały 32 trasy do 23 kierunków, ale z cenami tylko na 1–4 dni
w ciągu pół roku (cache Aviasales zawiera tylko to, czego ktoś szukał), więc silnik nie składał z nich żadnej okazji
tam i z powrotem. Kod zostaje; włączenie na próbę: zmienna `TP_CONN=1` (np. w kroku skanu w workflow). Przy wyłączonym
źródle skan usuwa jego stare ceny z bazy. Możliwy powrót: pokazywać te kierunki jako „od X zł” z linkiem do Aviasales
zamiast jako okazje.

Uzupełnienie przesiadek „zrób to sam”: jeden bilet z jedną przesiadką (np. LOT przez Warszawę, Lufthansa przez
Monachium) — przewoźnik odpowiada za przesiadkę, bagaż nadawany jest do celu. Dostawca `travelpayoutsConn`
(`server/src/providers/travelpayouts.ts`) pyta `prices_for_dates` z `direct=false` o wyloty z naszych lotnisk
i powroty do nich, miesiąc po miesiącu (ok. 70 zapytań, kilka sekund, w każdym skanie). Zostają tylko bilety
z dokładnie jedną przesiadką, do kierunków bez lotu bezpośredniego (także do innego lotniska w tym samym mieście),
poza Polską, do 4500 km i do 14 h podróży. Liczba przesiadek jest w kolumnie `fares.stops`.

Te ceny są trzymane **osobno** od lotów bezpośrednich (`Dataset.tickets`, w pliku statycznym w `data/hubs.json`
→ `tickets`), żeby nie „podmieniły” lotu bezpośredniego na tej samej trasie. W `connectionsFor` (silnik) dokładane
są dzień po dniu do tras „zrób to sam” — wygrywa tańsza opcja; typowa cena trasy to niższa z typowych (bilet
z historii Travelpayouts albo mediana z min. 4 terminów; przesiadka „zrób to sam”). Kierunki tylko z biletami
mają w `meta.viaDestinations` puste `via` i `ticket: true`. W szczegółach okazji: „1 przesiadka, jeden bilet
(przewoźnik)” i przycisk rezerwacji w Aviasales.

Hotele dla kierunków z przesiadką: identyfikatory TripAdvisora w `shared/hotel-geo.ts` (sprawdzone 2026-11-19:
hotele z listy leżą w danym mieście) i dodatkowe zapytanie „Z przesiadką” na końcu `scanHotelsForDeals` —
dostają hotele z puli zapytań, która zostanie po zwykłych kierunkach.

## 13a. Z lotniska do miasta (podstrona `?lotniska`)

Dla każdego lotniska docelowego: czym dojechać do centrum albo do wybranego hotelu, ile to trwa i ile kosztuje
bilet. Adresy: `?lotniska` (lista z wyszukiwarką), `?lotnisko=BGY`, `?lotnisko=BGY&hotel=45.70,9.66&hn=Nazwa`
(trasa do hotelu — link „dojazd z lotniska” przy każdym hotelu okazji).

- **Dane** (`shared/airport-transfers.ts`): ręcznie opisane dojazdy dla ok. 190 lotnisk — środek transportu,
  linia/przewoźnik, przystanek docelowy (ze współrzędnymi), czas i cena biletu w jedną stronę w walucie kraju,
  orientacyjnie (stan 2025/2026). Taksówka bez stałej stawki to szacunek: (15 zł + 4 zł/km drogi) × poziom cen
  w kraju, droga ≈ 1,3 × odległość w linii prostej. Ceny w złotych po kursie NBP (`meta.fx`). Test
  `server/test/transfers.test.ts` pilnuje, żeby każdy kierunek z hotelami miał dojazd.
- **Do hotelu**: ostatni odcinek od przystanku — pieszo do 1,5 km, dalej komunikacja miejska albo taksówka
  (szacunek). Dojazdy do innego miasta (np. z Bergamo do Mediolanu) są wtedy ukrywane. Oznaczenia „najszybciej”
  i „najtaniej”, link do trasy w Google Maps (komunikacją lub samochodem) i z przystanku do hotelu.
- **Mapa**: MapLibre GL + OpenFreeMap (styl `dark`, dane OpenStreetMap; darmowe, bez klucza i limitów). Linie są
  schematyczne (kierunek, nie przebieg trasy). Strona ładuje się osobnym plikiem JS (ok. 280 KB po kompresji),
  tylko na tej podstronie. CARTO wymaga dziś klucza API, a serwery kafelków OSM nie są do takiego użycia.
- **Koszt wyjazdu**: najtańszy dojazd komunikacją (bez niej taksówka podzielona na osoby, najwyżej 4) tam
  i z powrotem trafia do pełnego kosztu jako „Z lotniska do miasta i z powrotem” (`CostBreakdown.cityTransfer`);
  w szczegółach okazji jest też wiersz „Z lotniska: …” z linkiem do mapy.
- **Współrzędne hoteli**: Xotelo zwraca położenie hotelu na liście; zapisujemy je (`HotelInfo.lat/lon`), a listy
  zapisane wcześniej bez współrzędnych są pobierane ponownie.

## 13b. Wydajność, SEO i harmonogram (audyt 2026-11-19)

- **Wątek w tle**: w wersji statycznej dane (ok. 3 MB JSON) i liczenie okazji działają w Web Workerze
  (`web/src/lib/engine.worker.ts` → `static-engine.ts`); główny wątek dostaje gotowe wyniki. Przy szybkim
  przeklikiwaniu filtrów liczone jest tylko najnowsze zapytanie (starsze kończą się `AbortError`). Filtry → zapytanie:
  `web/src/lib/query.ts` (wspólne dla obu wątków).
- **Podział plików JS**: kontury krajów (`basemap.json`, ok. 330 KB) i mapa ulic (MapLibre, ok. 1 MB, wątek
  `maplibre-gl-worker-*.mjs` — `.htaccess` nadaje mu typ JavaScript) ładują się osobno. Skrypt Travelpayouts Drive
  wczytuje się po pierwszej interakcji albo 6 s po załadowaniu strony.
- **Brak przeskakiwania układu**: font zastępczy `Sofia Fallback` (Arial, `size-adjust: 92%`) ma szerokość zbliżoną
  do Sofia Sans; panel „Twój wyjazd” renderuje się od razu. Wynik: CLS 0 na telefonie, tablecie i komputerze.
- **Polskie nazwy miast**: `shared/city-names.ts` (stosowane w `getAirports`); lotniska jednego miasta muszą mieć tę
  samą nazwę.
- **SEO** (`server/src/seo.ts`, przy eksporcie): `lotnisko/<kod>.html` — statyczna strona „Jak dojechać z lotniska do
  centrum” dla każdego lotniska (ceny, czas, najtańszy lot, link do mapy i okazji, BreadcrumbList), `lotniska.html`,
  `sitemap.xml`, `robots.txt`. Nagłówki bezpieczeństwa w `web/public/.htaccess` (HSTS, nosniff, frame-ancestors,
  Referrer-Policy, Permissions-Policy).
- **Hosting**: LiteSpeed na seohost blokuje (429 na 5 min) zapytania z narzędzi (curl, HeadlessChrome) — testy
  i monitoring muszą wysyłać nagłówek User-Agent przeglądarki. Googlebot i podglądy linków przechodzą.
- **Harmonogram skanów**: GitHub pomija lub opóźnia część uruchomień z `schedule`. Główny zegar to cron-job.org,
  który wywołuje `workflow_dispatch` przez API (`pelny=false` co 2 h, `pelny=true` co 6 h). Harmonogram GitHuba zostaje
  jako zapas: krok „Czy skan jest potrzebny?” kończy uruchomienie, jeśli dane na stronie mają mniej niż 100 min
  (a dla pełnego skanu także `meta.fullScanAt` mniej niż 5 h).

### Konfiguracja cron-job.org

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate: repozytorium `lot-hunter`,
   uprawnienie **Actions: Read and write** (nic więcej), ważność np. 1 rok.
2. cron-job.org (darmowe konto) → Create cronjob, dwa zadania:
   - URL `https://api.github.com/repos/duszens/lot-hunter/actions/workflows/deploy.yml/dispatches`, metoda **POST**;
   - nagłówki: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `Content-Type: application/json`;
   - treść: `{"ref":"main","inputs":{"pelny":"false"}}` — co 2 h (np. 2, 4, 8, 10, 14, 16, 20, 22:05 UTC);
   - drugie zadanie z `{"ref":"main","inputs":{"pelny":"true"}}` — o 0, 6, 12, 18:05 UTC.
3. Odpowiedź 204 = uruchomiono. Po wygaśnięciu tokenu zadania zaczną zwracać 401 (cron-job.org wysyła e-mail).

## 13c. Planer podróży (podstrona `?planer`)

Kod: `web/src/components/PlannerPage.tsx`, logika `web/src/lib/plans.ts`. Wszystko w przeglądarce, bez serwera.

- **Start** (`?planer`, `?planer&cel=BCN`): kierunek, okno dat wylotu, liczba nocy, osoby, bagaż, lotniska wylotu.
  Silnik zwraca **wszystkie terminy** (opcja `DealQuery.allDates` wyłącza rozkładanie okazji co tydzień; próg rabatu −100%),
  posortowane po pełnym koszcie na osobę. Nad listą pasek „najtańszy wyjazd wg dnia wylotu” (klik = filtr dnia).
- **Plan** (`?planer=<id>`): zapis w `localStorage` (`lot-hunter:plans`, do 30 planów) z kopią okazji z dnia utworzenia.
  - Dzień po dniu: godziny lotów, wyjazd z domu (z „Twój wyjazd”), dojazd z lotniska, zameldowanie, wymeldowanie, najpóźniejszy
    wyjazd na lotnisko (2 h przed odlotem + dojazd). Godziny na zwiedzanie w dniu: 8–22, minus przylot/odlot (`tripDays`).
  - Pogoda: prognoza Open-Meteo, gdy wyjazd jest za ≤ 14 dni, inaczej średnia z lat; zachód słońca; święta w kraju (Nager.Date).
  - Atrakcje z przewodnika: dodawanie do dni, kolejność, przenoszenie, „zrobione”, własne punkty. „Rozłóż automatycznie”
    (`autoPlan`): priorytet z przewodnika + najbliższy sąsiad (0,8 km kary za pozycję), limit godzin dnia, wycieczka za miasto
    tylko na pełny dzień przy pobycie ≥ 3 dni.
  - Koszty: osoby, bagaż, wybór hotelu z ofert (lub „we własnym zakresie”), własne pozycje (na osobę / za grupę), CO₂.
  - Lista przed wyjazdem (`checklist`): dokumenty wg kraju, EKUZ, ubezpieczenie, rezerwacje, odprawa online, bagaż, pakowanie
    wg pogody, przejściówka, waluta, roaming, numer alarmowy.
  - Eksport `.ics` (`web/src/lib/ics.ts`: loty w UTC wg strefy lotniska, przypomnienia 24 h i 3 h, nocleg, dni planu), druk/PDF
    (jasne kolory w `@media print`), udostępnianie: plan skompresowany (deflate-raw, base64url) w `?planer#p=…` — po `#`,
    więc nie trafia na serwer; odbiorca może zapisać go u siebie.

## 13d. Co warto zobaczyć (podstrona `?zobacz`, strony SEO `zobacz/<kod>.html`)

- Treść: `shared/sights/*.ts` — 179 przewodników, ok. 980 miejsc, pisane ręcznie po polsku (rodzaj, czas zwiedzania, opis,
  wskazówka, tytuł artykułu Wikipedii). Lotniska tego samego miasta: `ALIASES`; nazwy regionów: `titles.ts`.
- `node scripts/build-sights.mjs [plik danych]` dokłada z Wikipedii położenie, link (polski artykuł, jeśli jest) i zdjęcie
  z Wikimedia Commons z autorem i licencją → `shared/sights/wiki.json` (zapis skrócony, rozwijany w `types.ts → expandWiki`).
  Skrypt sprawdza, czy artykuł istnieje i czy miejsce leży ≤ 160 km od lotniska (wycieczki ≤ 300 km). Uruchamiać po zmianie treści.
- Na stronie: osobne pliki JS (opisy ok. 70 KB, dane Wikipedii ok. 75 KB po kompresji), ładowane dopiero na tych podstronach
  i przy rozwinięciu okazji („Co warto zobaczyć” w szczegółach). Szkic położenia miejsc (SVG), pogoda w ciągu roku,
  dokumenty, waluta, poziom cen. Eksport tworzy `zobacz.html` i `zobacz/<kod>.html` (ItemList + TouristAttraction) w sitemap.

## 13e. Dodatki w okazji, PWA, poprawki

- W szczegółach okazji (`DealExtras.tsx`): prognoza na dni pobytu (≤ 14 dni), święta w kraju docelowym, dokumenty/MSZ
  (`shared/travel-info.ts`, stan 11.2026), CO₂ (ok. 90 g/pkm + 8% objazdu), „Co warto zobaczyć”, „Zaplanuj ten wyjazd”, „Do kalendarza”.
- PWA: `manifest.webmanifest`, ikony (`node web/scripts/build-icons.mjs`), `sw.js` — HTML i dane najpierw z sieci (offline:
  ostatnia wersja), pliki z hashem i zdjęcia Wikimedia z pamięci podręcznej.
- Mapa „Z lotniska do miasta”: MapLibre ładuje się dopiero po pierwszej interakcji (ruch myszy, dotyk, przewinięcie, klawisz);
  wcześniej lekki szkic SVG (`TransferSketch.tsx`). Blokada wątku przy wczytaniu (CPU ×4): ok. 800 ms → ok. 135 ms.
- Współrzędne lotnisk z `AIRPORT_FIX` stosowane globalnie w `getAirports` (BEM miało u dostawcy długość w Algierii — psuło
  mapę i klimat; klimat BEM przeliczony).
- Nawigacja między częściami serwisu: `SiteHeader.tsx`.

## 13f. Obserwowane, własne daty, porównanie, siatka cen i inne (20.11.2026, druga partia)

- **Obserwowane kierunki** (`web/src/lib/watch.ts`, `WatchBar.tsx`): gwiazdka „Obserwuj kierunek” w okazji i przewodniku;
  na stronie głównej pasek z najtańszym wyjazdem tam i z powrotem (2–7 nocy) i zmianą ceny od poprzedniej wizyty
  (`static-engine.ts → cheapest`). Zapis w `localStorage` — namiastka powiadomień bez serwera.
- **„Moje daty”** (Kiedy → „moje daty…”, adres `?wylot=&powrot=&flex=`): wszystkie kierunki w danym terminie ± 0–3 dni,
  wszystkie ceny, jeden termin na kierunek, sortowanie po koszcie całkowitym (`query.ts`).
- **Porównanie** (`Compare.tsx`): do 3 wyjazdów (sessionStorage), tabela: koszt, nocleg, dni zwiedzania, urlop, pogoda, morze,
  ceny na miejscu, dokument, CO₂, atrakcje.
- **Siatka cen** w okazji (`RouteMatrix.tsx`): dzień wylotu × liczba nocy z kalendarzy trasy.
- **Planer**: „Sprawdź aktualną cenę” (`static-engine.ts → dealById`, te same loty w ostatnim skanie) i „Weekend w ciemno”
  (budżet + weekend → 3 losowe wyjazdy ważone dniami zwiedzania i kosztem). Mapa ulic z trasą dni (`SightsStreetMap.tsx`,
  kolor = dzień). Lista: rejestracja w Odyseuszu poza UE.
- **Pociągi** (`shared/trains.ts`): czasy i ceny „od” z Krakowa i Katowic dla ok. 15 kierunków (orientacyjnie) + link do trasy.
- **Wydarzenia** (`shared/events.ts`): ok. 35 cyklicznych wydarzeń (jarmarki, karnawały, Fallas, Semana Santa, Oktoberfest…)
  z regułami dat; w okazji („W czasie pobytu”), w dniach planu i w przewodniku. Daty orientacyjne („zwykle”).
- **SEO tras**: eksport tworzy `loty/<kod>.html` (najtańszy lot w każdym miesiącu z KTW/KRK, typowa cena, najtańsze terminy,
  pogoda) i `loty.html`; w sitemap.
- **Przewodniki**: brakujące współrzędne z Wikidata (P625) i OpenStreetMap Nominatim; zdjęcia będące planami, mapami, herbami
  lub SVG są pomijane.
- **Wydajność**: lista okazji renderowana partiami (25, kolejne przy przewijaniu) — blokada wątku na telefonie ok. 2 s → ok. 0,5–0,9 s.

Do zrobienia później (wymaga serwera lub konta): wspólne planowanie z głosowaniem, Ticketmaster, analityka, Search Console,
monitoring, powiadomienia.

## 13g. Historia cen, RSS, wycieczki, dalsze lotniska i inne (21.11.2026)

Nowości po przeglądzie konkurencji (Google Flights, Skyscanner, Kiwi, Hopper, Going, AZair, Fly4free).

- **Historia ceny trasy.** Tabela `route_daily` (`server/src/route-history.ts`): najtańszy lot w jedną stronę na trasie
  zapisywany raz dziennie przy eksporcie. Brakujące dni (maks. 120) są odtwarzane z `fare_history`, przybliżenie: lot
  wyprzedany po drodze zostaje w odtworzonej historii. Plik `data/history.json` wczytywany przy otwarciu okazji. W szczegółach
  okazji jest wykres z najniższą i średnią ceną (`RouteHistory.tsx`). Na liście pojawia się etykieta „najniżej od N dni”
  (`lowestSince` w `DealRow.tsx`), gdy te loty nie były tańsze od co najmniej 7 dni obserwacji.
- **Kanały RSS** (`server/src/feeds.ts`): `rss.xml`, `rss-ktw.xml`, `rss-krk.xml`, `rss-do-300.xml`, `rss-weekendy.xml`,
  odświeżane przy każdym skanie. Identyfikator pozycji to id okazji z ceną, więc spadek ceny pojawia się jako nowa pozycja.
  Data pierwszego pojawienia się pozycji jest w `data/feed-state.json` (cache Actions). Linki do kanałów są w stopce strony;
  `.htaccess` podaje typ `application/rss+xml`.
- **Okazja dnia**: najlepsza okazja z wylotem za co najmniej 3 dni, ta sama przez cały dzień (`meta.dealOfDay`,
  stan w `data/feed-state.json`). Pokazywana w pasku nad listą (`QuickBar.tsx`).
- **„Od Twojej ostatniej wizyty”** (`SinceLastVisit.tsx`): przy pierwszym wczytaniu listy porównujemy ją z poprzednią wizytą
  (te same filtry, co najmniej 30 min wcześniej, zapis w `localStorage`). Panel pokazuje nowe kierunki i okazje tańsze o 10 zł
  lub więcej.
- **Ostatnia chwila**: filtr `soon` (`?wkrotce=1`) obejmuje wyloty od jutra przez 7 dni, bez progu rabatu i z jednym terminem
  na kierunek.
- **Opisz wyjazd** (`shared/nl-search.ts`): proste reguły bez AI zamieniają zdanie na filtry. Rozpoznawane są miesiąc, noce
  i dni, weekend, tydzień, „do N zł” (cena lotów) albo „budżet / z hotelem N zł”, „ciepło” (od 20°C), „upał” (od 28°C),
  „N stopni”, „plaża” lub „morze” (woda od 21°C), „bez urlopu” i „N dni urlopu”, „z Katowic”, „z Krakowa” itd., „w jedną
  stronę”, „objazdówka”, „najtaniej”, kraj albo miasto (odmiany przez rdzeń nazwy) oraz „ostatnia chwila”.
- **Dalsze lotniska wylotu: Wiedeń, Budapeszt, Praga, Berlin** (`FAR_ORIGINS`, dostawca `ryanair-far`). W „Więcej” są
  w grupie „Dalej, pociągiem”. Koszt dojazdu = pociąg z Krakowa lub Katowic (`shared/trains.ts`), przejazd z dworca na
  lotnisko i dojazd na dworzec (`farTransfer` w `web/src/lib/trip.ts`). Loty są w `data/far.json`, wczytywanym tylko po
  wybraniu takiego lotniska. W zbiorze danych trzymamy je osobno (`Dataset.far`), bo inaczej lot X → Wiedeń tworzyłby
  „przesiadki” do Wiednia.
- **Loty między kierunkami** (dostawca `ryanair-pairs`): A → B, gdy oba miasta mają lot bezpośredni z naszych lotnisk,
  do 1600 km, na 92 dni, maks. 2000 tras. Plik `data/pairs.json`.
- **Skan raz na dobę**: `ryanair-far` i `ryanair-pairs` są skanowane tylko w pełnym skanie i tylko wtedy, gdy ich dane mają
  ponad 20 h (`dailyDue` w `scanner.ts`; `FORCE_DAILY=1` wymusza skan). Trwa to razem ok. 1,5 min dziennie, więc limit
  minut GitHuba zostaje bezpieczny.
- **Wycieczki** (podstrona `?wycieczki`, `TripsPage.tsx`, logika w `shared/trips.ts`):
  - *Kilka miast*: gotowe pomysły (dwa miasta za granicą, 2–4 noce w każdym, najtańsze) albo trasa przez 2–3 wybrane
    miasta, w dowolnej lub zadanej kolejności.
  - *Razem ze znajomymi* (`?wycieczki=razem`): 2–4 osoby z różnych lotnisk, ten sam dzień przylotu i wylotu. Dla każdego
    kierunku pokazujemy najtańszy termin i sumę.
- **Kiedy jechać** (`shared/best-months.ts`): ocena każdego miesiąca w skali 0–100. Liczą się temperatura 21–27°C, mało
  deszczu, dużo słońca i nad morzem ciepła woda. Najlepsze miesiące mają ocenę najwyżej o 10 punktów niższą od najlepszej.
  Tabela jest w przewodniku (`BestMonths.tsx`) i na stronach `loty/<kod>.html`, a jedno zdanie podsumowania na stronach
  `zobacz/<kod>.html`.
- **Odprawa online w kalendarzu**: plik .ics zawiera osobne wydarzenie 24 h przed każdym lotem, z linkiem do odprawy
  przewoźnika.
- **Strony po angielsku**: `en/flights/<kod>.html` i `en/flights.html`, z `hreflang` między wersjami. Angielskie nazwy miast
  są w `CITY_EN` (`shared/city-names.ts`), nazwy krajów pochodzą z `Intl.DisplayNames`.

Do zrobienia po założeniu kont (szczegóły w pamięci projektu): Search Console i Bing, GoatCounter, powiadomienia (Cloudflare
Worker i Telegram lub ntfy), wspólne plany i synchronizacja, Ticketmaster, UptimeRobot i Sentry, Cloudflare CDN, link
partnerski Travelpayouts, wynajem auta i ubezpieczenie z linkiem partnerskim.

## 13h. Ferie, raport cen, krzywa cen, bagaż, dojazd na lotnisko, city breaki, stories, prognoza (21.11.2026)

- **Ferie i przerwy szkolne** (`shared/school.ts`): przerwy z kalendarza MEN 2026/2027 z weekendami na brzegach. Ferie zimowe
  są w trzech turach według województw (śląskie 16–31.01, mazowieckie 30.01–14.02, małopolskie 13–28.02); do tego przerwa
  świąteczna, przerwa wielkanocna i wakacje. Każda przerwa to osobny kafelek pod długimi weekendami (`school: true`). Po
  wybraniu szukamy wyjazdu mieszczącego się w przerwie, z liczbą nocy z filtra (`toQuery`). Przy przerwie podajemy, ile dni
  urlopu potrzebują rodzice. **Na kolejny rok szkolny trzeba dopisać terminy w `SCHOOL_BREAKS`** (MEN publikuje je w maju).
- **Raport cen** (`server/src/report.ts` → `raport.html`, odświeżany przy każdym skanie). Zawiera trasy, które najbardziej
  potaniały (z `route_daily` za 7 dni), najlepsze okazje, wyjazdy najtańsze w ciągu 30 dni, weekendy, najbliższe ferie
  i trasy, które podrożały. Strona jest w mapie strony i w nawigacji stron statycznych.
- **Cena a czas do wylotu** (`leadCurve` w `route-history.ts` → `history.json.lead`, porada `leadAdvice`, wykres `LeadCurve`):
  mediana ceny względem typowej w przedziałach 0–6, 7–13, 14–27, 28–55, 56–89 i 90+ dni do wylotu, z bieżącego kalendarza.
  Liczymy ją dla każdej trasy osobno albo dla wszystkich tras razem. Porada „nie warto długo czekać” pojawia się, gdy loty na
  najbliższe tygodnie są o co najmniej 15% droższe.
- **Bagaż według trasy** (`bagPrice` w `shared/trip.ts`): walizka 10 kg kosztuje 45–105 zł za lot, bagaż rejestrowany 20 kg
  95–185 zł. Cena zależy od długości trasy, a w lipcu, sierpniu i od 18 grudnia jest o 20% wyższa. Liczymy ją dla każdego
  lotu osobno; `TripSettings.bag` zastępuje stałe `bagCost`.
- **Dojazd na lotnisko i parking** (`shared/home-access.ts`): dla KTW pociąg Kolei Śląskich (taryfa „Taniej do Pyrzowic”
  13 zł), autobus AP, metrolinie i taksówka; dla KRK pociąg, autobusy 208/902 i taksówka. Do tego ceny parkingów. W „Twój
  wyjazd” można zaznaczyć „Jadę autem i zostawiam je na parkingu”: koszt parkingu za czas wyjazdu (`parkingCost`) jest
  dzielony na osoby (najwyżej 4 w aucie).
- **Gotowe city breaki** (`CityBreaks.tsx` na `?zobacz`): najtańsze weekendy z hotelem (2–3 noce) do miast z przewodnikiem,
  ze szkicem planu dnia po dniu. Przycisk „Zaplanuj” zakłada plan w planerze.
- **Obrazek do stories** (`web/src/lib/story.ts`): pionowa grafika 1080×1920 rysowana w przeglądarce dla każdej okazji.
  Na telefonie otwiera się udostępnianie pliku, na komputerze plik się pobiera.
- **Pogoda w weekend na mapie** (podpisy „weekend”): prognoza Open-Meteo na najbliższą sobotę i niedzielę dla wszystkich
  kierunków naraz (zapytanie z listą współrzędnych). ☀ oznacza słonecznie, ☂ szansę deszczu co najmniej 50%.

## 13i. Prognoza cen i lepsze przewodniki (22.11.2026)

- **Prognoza „spadnie czy wzrośnie?”** (`server/src/forecast.ts` → `history.json.forecast`, `priceForecast` w
  `shared/route-history.ts`, `PriceForecastLine` w `RouteHistory.tsx`, pod „Kupić teraz?” w szczegółach okazji).
  - Model uczy się na naszej historii zmian cen (`fare_history`, ostatnie 90 dni). Dla każdego lotu i każdego dnia
    obserwacji sprawdzamy, co działo się z ceną przez kolejne 3, 7 i 14 dni: czy dało się kupić taniej o 5% lub więcej
    i czy na końcu okna lot był droższy o 5% lub więcej.
  - Obserwacje są grupowane według dni do wylotu (przedziały jak w krzywej cen) i ceny względem typowej ceny trasy
    (mediana obecnego kalendarza; progi 0,75 / 0,9 / 1,1 / 1,3). Gdy komórka ma za mało danych, bierzemy sam przedział dni.
  - Komórka liczy się od 150 obserwacji z co najmniej 5 tras. Horyzont pokazujemy dopiero, gdy jest oparty na co najmniej
    5 różnych dniach obserwacji (`FORECAST_MIN_DAYS`). Prognoza 3-dniowa pojawi się więc ok. 26.11, 7-dniowa ok. 30.11,
    a 14-dniowa ok. 7.12.2026. Strona wybiera najdłuższy horyzont krótszy niż czas do wylotu.
  - Werdykt: „Kupuj”, gdy podobne loty drożały w co najmniej 35% przypadków i o 10 pkt częściej niż taniały; „Można
    poczekać” w odwrotnej sytuacji; w pozostałych „Bez wyraźnego kierunku”. Przy wyjeździe tam i z powrotem łączymy oba
    loty średnią ważoną ceną.
  - Strumieniowe czytanie bazy i histogram zmian (co 1 pkt proc.): ok. 3 s przy 200 tys. wpisów, pamięć nie rośnie
    z wielkością historii. Plik `history.json` rośnie o ok. 10 KB.
- **Przewodniki**: nowe Koszyce (KSC) i Banja Luka (BNX). Dopisane miejsca dla Figari (Porto-Vecchio, Filitosa, Sartène),
  Fuerteventury, Nadoru, Ibizy, Saragossy i Kutaisi. Uzupełnione tytuły artykułów Wikipedii (także hiszpańskiej, polskiej
  i włoskiej) tam, gdzie brakowało zdjęcia lub położenia: +36 zdjęć, +32 punkty na mapie.

## 13j. Planer urlopu, jednodniowe wypady, quiz, informacje praktyczne, strony zbiorcze, powiadomienia, widżet (22.11.2026)

- **Planer urlopu** (`?urlop`, `LeavePage.tsx`, logika `shared/leave-planner.ts`): kandydaci to okna od 3 do 16 dni, które
  zaczynają się i kończą dniem wolnym, z najwyżej 10 dniami urlopu i co najmniej 1,4 dnia wolnego na każdy dzień urlopu.
  Programowanie dynamiczne wybiera najwyżej K okien, które na siebie nie nachodzą, mieszczą się w budżecie urlopu i dają
  najwięcej dni wolnego. Opcjonalnie jedno z nich musi być latem (czerwiec–wrzesień, co najmniej 9 dni); gdy lato już
  minęło, ten warunek jest pomijany. Od października domyślnie planujemy następny rok. Do tego kalendarz roku, eksport
  .ics i najtańsze kierunki dla terminów w horyzoncie cen (`dealsMany` w `static-engine.ts`: jedno wywołanie wątku, bo
  kolejne zapytania `deals` odrzucają starsze). Parametry w adresie: `rok`, `dni`, `wyjazdy`, `lato=0`.
- **Jednodniowe wypady** (`?wycieczki=dzien`, zakładka „Jeden dzień”, `shared/daytrips.ts`): wylot i powrót tego samego
  dnia z dowolnego z wybranych lotnisk. W mieście co najmniej N godzin, licząc od godziny po przylocie do 1,5 h przed
  odlotem. Przylot do domu najpóźniej o 1:30. Brakującą godzinę przylotu szacujemy z odległości. Dojazd z lotniska liczymy
  tylko komunikacją, bez taksówki. Kalendarz ma najtańszy lot dnia na trasie, więc część kombinacji może umknąć.
- **Dokąd polecieć?** (`?dokad`, `QuizPage.tsx`): sześć pytań (co lubisz, kiedy, na ile, budżet, czas lotu, pogoda). Okazje
  liczy silnik z `perRoute: 1`, a ranking składa się z ceny względem innych kierunków (40 pkt), rabatu, pogody i dopasowania
  do przewodnika (plaże, zabytki, przyroda) oraz temperatury morza. Każdy wynik ma uzasadnienie.
- **Filtr długości lotu** (`maxFlight` w filtrach, `?lot=180`; `maxFlightMin` w `DealQuery`): szacunek z odległości
  (`flightMinutes`). W „Opisz wyjazd” działają frazy „do 3 h lotu”, „max 2,5 godziny lotu” i „krótki lot”.
- **Informacje praktyczne** (`shared/country-tips.ts`): napiwki, woda z kranu, płatności (karta, gotówka, waluta lokalna
  przy płatności kartą), roaming poza UE (osobno Wielka Brytania i Szwajcaria) i uwagi dla każdego kraju z `COUNTRY_INFO`.
  Pokazywane w szczegółach okazji („Na miejscu…”), w przewodniku i na stronach `zobacz/<kod>.html`.
- **Strony zbiorcze** (`server/src/seo-extra.ts`):
  - `tanie-loty/<miesiąc>-<rok>.html`: 6–7 kolejnych miesięcy.
  - `tanie-loty/cieple-kraje.html` (od 22°C), `weekend.html`, `do-300-zl.html`, `jednodniowe.html`, `z-katowic.html`,
    `z-krakowa.html`.
  - Spis `tanie-loty.html`.
  - `odloty/ktw.html` i `odloty/krk.html`: najbliższe 7 dni, godziny i najtańszy lot dnia na trasie.
  - Wszystkie trafiają do sitemap; w nawigacji stron statycznych jest link „Tanie loty”. Strony z minionych miesięcy zostają
    na serwerze (deploy niczego nie usuwa), ale wypadają z sitemap.
- **Powiadomienia o spadkach cen bez serwera** (`web/src/lib/notify.ts`, `web/public/sw.js`): przycisk „Powiadamiaj
  o spadkach cen” w pasku obserwowanych. Strona zapisuje listę kierunków i ostatnio znane ceny w pamięci podręcznej
  `lh-watch` (plik `watch-state.json`). Service worker porównuje je z `data/history.json`: najtańszy lot w jedną stronę
  z KTW lub KRK, ostatni dzień. Powiadomienie systemowe pojawia się przy spadku o co najmniej 7% i 10 zł; kliknięcie otwiera
  okazje do kierunku. Kiedy sprawdzamy:
  - w zainstalowanej aplikacji Chrome lub Edge: Periodic Background Sync co ok. 6 h, również przy zamkniętej karcie;
  - w pozostałych przeglądarkach: co 2 h, gdy karta jest otwarta w tle.
- **Prognoza na liście**: etykieta „prognoza: kupuj” lub „prognoza: można czekać” przy wyraźnym werdykcie (`ForecastBadge`).
- **Widżet** (`web/public/widget.html` + `data/widget.json` z każdego skanu; strona z kodem `widzet.html`): `<iframe>` z 3–10
  okazjami; parametry `z=KTW|KRK`, `n`, `motyw=jasny`. W `.htaccess` tylko `widget.html` może być osadzany w cudzych ramkach
  (`frame-ancestors *`); reszta zostaje z `SAMEORIGIN`.
- **Kursy NBP**: bieżąca tabela pobierana z adresu `last/1`, ponawianie zapytań, tabela B opcjonalna. Ostatnie udane kursy są
  w `data/fx.json` (cache Actions) i służą jako zapas przy przerwie w API.

## 13k. Narzędzia: odszkodowanie, bagaż, pakowanie, pociąg czy samolot, mapa podróżnika, rekordy (23.11.2026)

Nowa pozycja w menu „Narzędzia” (`?narzedzia`, `ToolsPage.tsx`; wspólne elementy w `ToolUi.tsx`). Routing podstron
w `web/src/main.tsx` (tablica `PAGES`).

- **Odszkodowanie za lot** (`?odszkodowanie`, `?odszkodowanie=KTW-AGP`; `ClaimPage.tsx`, logika `shared/eu261.ts`):
  rozporządzenie 261/2004 z orzecznictwem TSUE. Przedziały 250/400/600 € (lot w UE ponad 1500 km zawsze 400 €).
  Opóźnienie liczy się od 3 h w miejscu docelowym; ponad 3500 km poza UE przy 3–4 h kwota spada o połowę. Odwołanie:
  14+ dni przed wylotem nic się nie należy, 7–13 i poniżej 7 dni według warunków lotu zastępczego (art. 5), obniżka 50%
  według art. 7 ust. 2. Przy odmowie wejścia przyczyna nie ma znaczenia. Zasięg: odlot z UE/EOG/CH, przylot do UE
  przewoźnikiem z listy `EU_CARRIERS`, odlot z Wielkiej Brytanii według UK261 (220/350/520 £). Kwota w złotych z kursu
  NBP (`meta.fx.de` / `meta.fx.gb`). Wniosek PL/EN do skopiowania (`claimLetter`); dane zostają w przeglądarce.
- **Czy mój bagaż się zmieści?** (`?bagaz`; `BagsPage.tsx`, dane `shared/cabin-bags.ts`, stan XI 2026): 15 linii, mały
  bagaż pod fotel i walizka kabinowa. Porównanie po posortowaniu wymiarów (torbę można obrócić) i z wagą. Ostatnia torba
  w `localStorage` `lh-bag`. Dopłaty z `bagPrice` (`shared/trip.ts`).
- **Co spakować?** (`?pakowanie=AGP&m=8&n=5&bag=cabin&dzieci=1`; `PackingPage.tsx`, reguły `shared/packing.ts`): lista
  z klimatu (`CLIMATE`), morza (`SEA`) i `COUNTRY_INFO` (dokument, EKUZ, roaming, gniazdka). Odhaczone rzeczy w
  `localStorage` `lh-pack`, osobno dla każdego zestawu parametrów (najwyżej 20 list). Link z
  parametrami jest w szczegółach okazji.
- **Lecieć czy jechać?** (`?pociag`; `TrainPage.tsx`, `shared/train-vs-flight.ts`): od centrum do centrum. Samolot to
  dojazd na lotnisko (`HOME_TO_AIRPORT`), 90 min na lotnisku, lot z odległości, 15 min na wyjście i najtańszy dojazd
  komunikacją (`cheapestTransit`). Pociąg z `shared/trains.ts`. Koszt tam i z powrotem: najtańszy wyjazd 2–7 nocy
  (`fetchCheapest`) plus dojazdy. Pokazujemy tylko kierunki z lotami z wybranego miasta. Wiedeń, Praga i Budapeszt są
  w danych dalszymi lotniskami wylotu (bez `from`), więc sprawdzamy, czy jest lot.
- **Mapa podróżnika** (`?mapa`, `?mapa&kraje=es,it`; `TravelMapPage.tsx`, `web/src/lib/visited.ts`): kontury z
  `basemap.json` (kody liczbowe ISO → dwuliterowe w `ISO_NUM`), kliknięcie zaznacza kraj (`localStorage` `lh-visited`).
  Pokazujemy statystyki (Europa: 45 krajów bez Polski), najtańszy wyjazd do każdego kraju, w którym użytkownik jeszcze nie
  był, link z listą krajów i obrazek PNG 1080×1080 (Path2D z tych samych konturów).
- **Rekordy cen** (`?rekordy`; `RecordsPage.tsx`, `shared/records.ts`): z `data/history.json`. Rekord to cena co najmniej
  5% niższa niż wcześniejsze minimum, przy co najmniej 5 dniach obserwacji, w ostatnich 7 dniach. Do tego spadki w tydzień
  (od 10%) i najniższe ceny w historii.
- **Strony statyczne** (`server/src/seo-tools.ts`, wołane z `writeSeoPages`, wszystkie w sitemap):
  - `odszkodowanie.html` (FAQ w JSON-LD) i `odszkodowanie/<kod>.html` dla każdego kierunku bezpośredniego: odległość,
    kwota, przewoźnicy na trasie, czy powrót podlega przepisom;
  - `bagaz-podreczny.html` (FAQ w JSON-LD);
  - `pociag-czy-samolot.html`;
  - `rekordy.html` i `rss-rekordy.xml`: pozycja = trasa + cena + dzień.
  W nawigacji stron statycznych jest link „Narzędzia”.

## 14. Ograniczenia i rozwiązywanie problemów

- Ceny są za osobę, w jedną stronę, bez bagażu rejestrowanego. Przed zakupem trzeba je sprawdzić u przewoźnika.
- Ryanair i Travelpayouts mogą zmienić API. Objaw: w logu skanu błędy typu `HTTP 404` lub `HTTP 403`
  dla jednego źródła. Błąd jednego źródła nie usuwa danych z pozostałych.
- Pusta lista okazji przy wąskich filtrach to normalne. Wystarczy obniżyć próg rabatu albo poszerzyć zakres nocy lub miesięcy.
- Po zmianie `.env` trzeba ponownie uruchomić serwer.
- `npm run check:travelpayouts` z błędem 401 oznacza nieprawidłowy token.

## 15. Dziennik decyzji

| Decyzja | Powód |
|---|---|
| Node.js + TypeScript bez kompilacji, wbudowany SQLite | zero zależności natywnych, prosty start (`npm install` i gotowe) |
| Kalendarz „najtańszy lot na dzień” zamiast pojedynczych wyszukiwań | pozwala złożyć wszystkie kombinacje wylot + powrót i policzyć typową cenę |
| Typowa cena z mediany, nie ze średniej | odporna na pojedyncze bardzo drogie terminy (święta) |
| Powrót na drugie lotnisko | KTW i KRK dzieli ok. 80 km, co często daje dużo tańszy wyjazd |
| Wizz Air przez Travelpayouts | bezpośrednie API Wizz Air jest chronione przed automatami |
| Hotele najpierw jako linki z dopasowanymi datami | działa od razu bez klucza API, a interfejs jest gotowy pod prawdziwe ceny |
| Ceny hoteli z Xotelo, mapowanie miast sprawdzone ręcznie | jedyne darmowe źródło cen hoteli na konkretne daty; wyszukiwanie miast w Xotelo jest płatne |
| Własna mapa SVG zamiast kafelków (Leaflet/MapLibre) | spójny ciemny styl, brak zależności od serwera map i limitów, mniejszy rozmiar |
| Czas na miejscu liczony z godzin lotów, nie z liczby nocy | wylot o 22:00 i powrót o 6:00 to formalnie 2 noce, ale prawie bez zwiedzania |
| Poziom cen z Eurostatu i Banku Światowego zamiast serwisów kosztów życia | darmowe, oficjalne, porównywalne między krajami; dane roczne wystarczą |
| Okoliczne lotniska domyślnie wyłączone, dojazd zawsze liczony | lista dla KTW/KRK bez zmian, a dalsze lotnisko wygrywa tylko, gdy oszczędność pokrywa dojazd |
| Przesiadki z kalendarzy Ryanair przez huby Schengen, odcinki w osobnym pliku | jedyne darmowe pełne źródło; bez kontroli granicznej; strona nie pobiera danych, których użytkownik nie potrzebuje |
| Wersja statyczna + GitHub Actions zamiast serwera | hosting seohost (SH 1) nie uruchamia Node; silnik okazji działa w przeglądarce, skan na GitHubie za darmo (loty co 2 h, hotele co 6 h) |
