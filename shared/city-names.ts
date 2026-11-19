/**
 * Polskie nazwy miast. Źródła (Ryanair, Travelpayouts) podają część nazw po angielsku albo w miejscowej pisowni
 * („Munich”, „Copenhagen”, „IASI”). Lotniska tego samego miasta muszą mieć tę samą nazwę — od tego zależy
 * np. wykluczanie przesiadek do miast, do których mamy lot bezpośredni.
 */
export const CITY_PL: Record<string, string> = {
  AGP: 'Malaga', AMM: 'Amman', BEG: 'Belgrad', BRN: 'Berno', BSL: 'Bazylea', BVA: 'Paryż', BZR: 'Béziers',
  CDG: 'Paryż', CDT: 'Castellón', CLJ: 'Kluż-Napoka', CPH: 'Kopenhaga', DBV: 'Dubrownik', DOH: 'Doha',
  DUS: 'Düsseldorf', DXB: 'Dubaj', EFL: 'Kefalinia', EVN: 'Erywań', FLR: 'Florencja', FNI: 'Nîmes',
  GOT: 'Göteborg', GVA: 'Genewa', GYD: 'Baku', IAS: 'Jassy', ICN: 'Seul', IST: 'Stambuł', JSI: 'Skiatos',
  JTR: 'Santorini', KEF: 'Reykjavík', KGS: 'Kos', LCA: 'Larnaka', LEI: 'Almería', LJU: 'Lublana',
  LUX: 'Luksemburg', LXS: 'Lemnos', MUC: 'Monachium', NRN: 'Düsseldorf', ORY: 'Paryż', PVK: 'Preweza',
  QSR: 'Salerno', RMO: 'Kiszyniów', SCQ: 'Santiago de Compostela', SHJ: 'Szardża', SJJ: 'Sarajewo',
  SPC: 'Santa Cruz de La Palma', SSH: 'Szarm el-Szejk', SXB: 'Strasburg', TAS: 'Taszkent', TLV: 'Tel Awiw',
  TTU: 'Tetuan', VAR: 'Warna', VKO: 'Moskwa', VNO: 'Wilno', VOL: 'Wolos', WAW: 'Warszawa', ZRH: 'Zurych',
};

/** Nazwa miasta po polsku (bez zbędnych spacji); nieznane — jak w źródle. */
export const cityPl = (code: string, city: string) => CITY_PL[code] ?? city.trim();
