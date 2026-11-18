/**
 * `npm run check:travelpayouts` — sprawdza token Travelpayouts i pokazuje, co API zwraca
 * (przewoźnicy, przykładowe ceny, tryb pobierania lotów powrotnych).
 */
import { config } from './config.ts';
import { addDays, todayPL } from './dates.ts';
import { airlineName, checkTravelpayouts } from './providers/travelpayouts.ts';

if (!config.travelpayoutsToken) {
  console.log(`Brak tokenu. Żeby dodać Wizz Air, LOT i innych przewoźników:
  1. Załóż darmowe konto: https://www.travelpayouts.com
  2. Skopiuj token: https://www.travelpayouts.com/programs/100/tools/api
  3. Wpisz go do pliku .env:  TRAVELPAYOUTS_TOKEN=twój_token
  4. Uruchom ponownie:        npm run check:travelpayouts`);
  process.exit(1);
}

const origin = process.argv[2]?.toUpperCase() || config.origins[0];
const month = addDays(todayPL(), 30).slice(0, 7);
console.log(`Sprawdzam Travelpayouts: wyloty z ${origin} w ${month}…`);

try {
  const { outbound, inbound, inboundMode } = await checkTravelpayouts(origin, month);
  const byAirline = new Map<string, number>();
  for (const t of outbound) byAirline.set(airlineName(t.airline), (byAirline.get(airlineName(t.airline)) ?? 0) + 1);
  const dests = new Set(outbound.map((t) => t.destination_airport));

  console.log(`\n✔ Token działa. ${outbound.length} biletów do ${dests.size} miejsc.`);
  console.log(
    `Przewoźnicy: ${[...byAirline].sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a} (${n})`).join(', ') || 'brak'}`,
  );
  console.log('\nNajtańsze:');
  for (const t of outbound.slice(0, 8)) {
    console.log(
      `  ${t.departure_at.slice(0, 16).replace('T', ' ')}  ${t.origin_airport}→${t.destination_airport}  ` +
        `${airlineName(t.airline).padEnd(14)} ${Math.round(t.price)} zł`,
    );
  }
  console.log(
    inboundMode === 'destination-only'
      ? `\nLoty powrotne: zapytanie „tylko lotnisko docelowe” działa (${inbound.length} biletów do ${origin}).`
      : `\nLoty powrotne: API nie przyjmuje zapytań tylko o lotnisko docelowe, skaner użyje zapytań trasa po trasie.`,
  );
  if (!outbound.length) {
    console.log('\nUwaga: pusty wynik. Cache Aviasales ma ceny tylko dla tras, których ktoś ostatnio szukał. Spróbuj innego miesiąca lub lotniska.');
  }
} catch (e) {
  const msg = (e as Error).message;
  console.error(`\n✖ Błąd: ${msg}`);
  if (/401/.test(msg)) console.error('Token jest nieprawidłowy. Skopiuj go ponownie z panelu Travelpayouts.');
  process.exit(1);
}
