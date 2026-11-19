/**
 * CLI: `npm run scan` — pobiera ceny, potem wypisuje najlepsze okazje.
 * `npm run scan -- --deals-only` — tylko wypisuje okazje z bazy.
 */
import { config } from './config.ts';
import { findDeals } from './deals.ts';
import { runScan } from './scanner.ts';

const args = process.argv.slice(2);
if (!args.includes('--deals-only')) {
  const res = await runScan((m) => console.log(m));
  if (!res.ok) process.exitCode = 1;
}

const { deals, candidates } = findDeals({
  origins: config.homeOrigins,
  tripType: args.includes('--oneway') ? 'oneway' : 'return',
  minNights: 2,
  maxNights: 7,
  mixAirports: true,
  minDiscount: 0.25,
  perRoute: 2,
  sort: 'score',
  limit: 25,
});

const zl = (n: number) => `${Math.round(n)} zł`;
console.log(`\nNajlepsze okazje (${deals.length} z ${candidates} sprawdzonych kombinacji):\n`);
for (const d of deals) {
  const back = d.inbound ? ` ⇄ ${d.inbound.date} → ${d.returnTo?.code} (${d.nights} nocy)` : '';
  console.log(
    `${String(d.score).padStart(3)}  ${d.origin.code}→${d.destination.code} ${d.destination.city.padEnd(18)} ` +
      `${d.outbound.date}${back}  ${zl(d.price).padStart(8)}  (zwykle ${zl(d.typicalPrice)}, -${Math.round(d.discount * 100)}%)`,
  );
}
