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

/**
 * Angielskie nazwy miast (strony dla wyszukiwarek po angielsku, en/flights/<kod>.html) — tylko te,
 * które różnią się od polskich; pozostałe są takie same w obu językach.
 */
export const CITY_EN: Record<string, string> = {
  Ateny: 'Athens', Mediolan: 'Milan', Rzym: 'Rome', Neapol: 'Naples', Wenecja: 'Venice', Turyn: 'Turin', Genua: 'Genoa',
  Florencja: 'Florence', Bolonia: 'Bologna', Piza: 'Pisa', Werona: 'Verona', Paryż: 'Paris', Londyn: 'London',
  Bruksela: 'Brussels', Lizbona: 'Lisbon', Walencja: 'Valencia', Sewilla: 'Seville', Saragossa: 'Zaragoza',
  Kopenhaga: 'Copenhagen', Sztokholm: 'Stockholm', Monachium: 'Munich', Kolonia: 'Cologne', Norymberga: 'Nuremberg',
  Brema: 'Bremen', Lubeka: 'Lübeck', Wiedeń: 'Vienna', Praga: 'Prague', Wilno: 'Vilnius', Kowno: 'Kaunas', Ryga: 'Riga',
  Lublana: 'Ljubljana', Zagrzeb: 'Zagreb', Belgrad: 'Belgrade', Bukareszt: 'Bucharest', Jassy: 'Iași',
  'Kluż-Napoka': 'Cluj-Napoca', Kiszyniów: 'Chișinău', Erywań: 'Yerevan', Stambuł: 'Istanbul', 'Tel Awiw': 'Tel Aviv',
  Saloniki: 'Thessaloniki', Korfu: 'Corfu', Rodos: 'Rhodes', Zakintos: 'Zakynthos', Kefalinia: 'Kefalonia', Preweza: 'Preveza',
  Wolos: 'Volos', Skiatos: 'Skiathos', Larnaka: 'Larnaca', Pafos: 'Paphos', Genewa: 'Geneva', Bazylea: 'Basel', Zurych: 'Zurich',
  Berno: 'Bern', Strasburg: 'Strasbourg', Luksemburg: 'Luxembourg', Marsylia: 'Marseille', Tuluza: 'Toulouse',
  Dubrownik: 'Dubrovnik', Szardża: 'Sharjah', Dubaj: 'Dubai', 'Szarm el-Szejk': 'Sharm El Sheikh', Marrakesz: 'Marrakesh',
  Tanger: 'Tangier', Tetuan: 'Tetouan', Wadżda: 'Oujda', 'As-Sawira': 'Essaouira', Taszkent: 'Tashkent', Seul: 'Seoul',
  Sarajewo: 'Sarajevo', Warna: 'Varna', Ankona: 'Ancona', Triest: 'Trieste', Katania: 'Catania', Göteborg: 'Gothenburg',
  Edynburg: 'Edinburgh', Moskwa: 'Moscow', Warszawa: 'Warsaw', Kraków: 'Krakow', Budapeszt: 'Budapest',
  Wrocław: 'Wroclaw', Ostrawa: 'Ostrava', Rzeszów: 'Rzeszow', Bergamo: 'Bergamo', Alghero: 'Alghero', Sofia: 'Sofia',
  Kutaisi: 'Kutaisi', Tbilisi: 'Tbilisi', Fez: 'Fes', Akaba: 'Aqaba', Kair: 'Cairo', Teneryfa: 'Tenerife',
  Lanzarote: 'Lanzarote', Majorka: 'Mallorca', 'Palma de Mallorca': 'Palma de Mallorca', Kreta: 'Crete', Sycylia: 'Sicily',
  Sardynia: 'Sardinia', Maderia: 'Madeira', Funchal: 'Funchal', Kalabria: 'Calabria', Nicea: 'Nice', Bordeaux: 'Bordeaux',
  Haga: 'The Hague', Antwerpia: 'Antwerp', Akwizgran: 'Aachen', Drezno: 'Dresden', Lipsk: 'Leipzig',
  Hanower: 'Hanover', Frankfurt: 'Frankfurt', Salzburg: 'Salzburg', Innsbruck: 'Innsbruck', Bratysława: 'Bratislava',
  Koszyce: 'Košice', Podgorica: 'Podgorica', Tirana: 'Tirana', Skopje: 'Skopje', Mińsk: 'Minsk', Kijów: 'Kyiv', Lwów: 'Lviv',
  Odessa: 'Odesa', Charków: 'Kharkiv', Aarhus: 'Aarhus', Billund: 'Billund', Oslo: 'Oslo',
  Bergen: 'Bergen', Tampere: 'Tampere', Helsinki: 'Helsinki', Tallinn: 'Tallinn', Reykjavík: 'Reykjavik', Dublin: 'Dublin',
};

/** Nazwa miasta po angielsku (z polskiej). */
export const cityEn = (pl: string) => CITY_EN[pl] ?? pl;
