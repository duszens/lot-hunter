/**
 * Lotnisko (IATA) → identyfikator miasta w TripAdvisorze, używany przez Xotelo do listy hoteli.
 * Każdy wpis sprawdzony 2026-11-18 (kierunki z przesiadką 2026-11-19): hotele z listy leżą w promieniu kilkudziesięciu km od lotniska
 * i w mieście, do którego kierunek prowadzi (np. TSF → Wenecja, SNN → Limerick).
 * Nowy kierunek bez wpisu dostaje tylko linki do wyszukiwarek hoteli.
 */
export const HOTEL_GEO: Record<string, string> = {
  AAR: 'g189530', // Aarhus
  ABZ: 'g186487', // Aberdeen
  ACE: 'g187477', // Lanzarote
  AGA: 'g293731', // Agadir
  AGP: 'g187438', // Malaga
  AHO: 'g187880', // Alghero
  ALC: 'g1064230', // Alicante
  AMS: 'g188590', // Amsterdam
  AOI: 'g187795', // Ankona
  ARN: 'g189852', // Sztokholm
  ATH: 'g189400', // Ateny
  AYT: 'g297962', // Antalya
  BBU: 'g294458', // Bukareszt
  BCN: 'g187497', // Barcelona
  BDS: 'g187875', // Brindisi
  BEM: 'g734464', // Beni Mellal
  BER: 'g187323', // Berlin
  BFS: 'g186470', // Belfast
  BGY: 'g187830', // Bergamo
  BHX: 'g186402', // Birmingham
  BIO: 'g187454', // Bilbao
  BIQ: 'g187080', // Biarritz
  BLQ: 'g187801', // Bolonia
  BOH: 'g186262', // Bournemouth
  BOJ: 'g635766', // Burgas
  BRE: 'g187325', // Brema
  BRI: 'g187874', // Bari
  BRQ: 'g274714', // Brno
  BRS: 'g186220', // Bristol
  BSL: 'g188049', // Basel
  BTS: 'g274924', // Bratysława
  BUD: 'g274887', // Budapeszt
  BVA: 'g187147', // Paryż
  BZG: 'g274823', // Bydgoszcz
  BZR: 'g196600', // Béziers
  CAG: 'g187881', // Cagliari
  CCF: 'g13320446', // Carcassonne
  CDG: 'g187147', // Paryż
  CDT: 'g187522', // Castellon
  CFU: 'g189458', // Korfu
  CGN: 'g187371', // Kolonia
  CHQ: 'g189415', // Chania
  CIA: 'g187791', // Rzym
  CLJ: 'g298474', // Kluż-Napoka
  CPH: 'g189541', // Copenhagen
  CRL: 'g188646', // Charleroi
  CRV: 'g194748', // Crotone
  CTA: 'g187888', // Katania
  CWL: 'g186460', // Cardiff
  DBV: 'g295371', // Dubrovnik
  DTM: 'g187372', // Dortmund
  DUB: 'g186605', // Dublin
  EDI: 'g186525', // Edynburg
  EIN: 'g188582', // Eindhoven
  EMA: 'g186356', // East Midlands
  ESU: 'g298349', // As-Sawira
  EXT: 'g186254', // Exeter
  FAO: 'g189116', // Faro
  FCO: 'g187791', // Rzym
  FDH: 'g198398', // Friedrichshafen
  FEZ: 'g293733', // Fez
  FKB: 'g187289', // Karlsruhe
  FMM: 'g198464', // Memmingen
  FMO: 'g187382', // Münster
  FNC: 'g189167', // Funchal
  FNI: 'g187154', // Nîmes
  FSC: 'g196484', // Porto-Vecchio (Figari)
  FUE: 'g187467', // Fuerteventura
  GDN: 'g274725', // Gdańsk
  GLA: 'g186534', // Glasgow
  GOA: 'g187823', // Genua
  GOT: 'g189894', // Gothenburg
  GRO: 'g187499', // Girona
  GVA: 'g188057', // Geneva
  HAM: 'g187331', // Hamburg
  HEL: 'g189934', // Helsinki
  HER: 'g189417', // Heraklion
  HHN: 'g187337', // Frankfurt
  HRG: 'g297549', // Hurghada
  IAS: 'g304060', // Jassy
  IBZ: 'g187460', // Ibiza
  ICN: 'g294197', // Seul
  IST: 'g293974', // Istanbul
  KEF: 'g189970', // Reykjavik
  KIR: 'g186612', // Killarney (Kerry)
  KUN: 'g274948', // Kowno
  KUT: 'g815359', // Kutaisi
  LBA: 'g186411', // Leeds
  LBC: 'g187331', // Hamburg (Lubeka)
  LCA: 'g190379', // Larnaca
  LCJ: 'g274837', // Łódź
  LDE: 'g187171', // Lourdes
  LEI: 'g187429', // Almería
  LGW: 'g186338', // Londyn
  LIS: 'g189158', // Lizbona
  LNZ: 'g190428', // Linz
  LPA: 'g187472', // Gran Canaria
  LPL: 'g186337', // Liverpool
  LTN: 'g186338', // Londyn
  LUX: 'g190356', // Luksemburg
  LUZ: 'g274818', // Lublin
  MAD: 'g187514', // Madryt
  MAH: 'g187464', // Minorka
  MAN: 'g187069', // Manchester
  MLA: 'g190311', // Malta
  MME: 'g186394', // Newcastle
  MRS: 'g187253', // Marsylia
  MUC: 'g187309', // Monachium
  MXP: 'g187849', // Mediolan
  NAP: 'g187785', // Neapol
  NCL: 'g186394', // Newcastle
  NDR: 'g1056645', // Nador
  NOC: 'g186627', // Westport (Knock)
  NQY: 'g186239', // Newquay
  NRN: 'g187373', // Düsseldorf
  NWI: 'g186342', // Norwich
  OLB: 'g187883', // Olbia
  OPO: 'g189180', // Porto
  ORK: 'g186600', // Cork
  OSL: 'g190479', // Oslo
  OTP: 'g294458', // Bukareszt
  OUD: 'g298351', // Wadżda
  PAD: 'g187384', // Paderborn
  PED: 'g274705', // Pardubice
  PEG: 'g187907', // Perugia
  PFO: 'g190384', // Pafos
  PGF: 'g187156', // Perpignan
  PIK: 'g186534', // Glasgow
  PMI: 'g187463', // Palma
  PMO: 'g187890', // Palermo
  POZ: 'g274847', // Poznań
  PRG: 'g274707', // Praga
  PSA: 'g187899', // Piza
  PSR: 'g187770', // Pescara
  QSR: 'g187781', // Salerno
  RAK: 'g293734', // Marrakesz
  RBA: 'g293736', // Rabat
  REG: 'g187777', // Reggio Calabria
  REU: 'g666512', // Reus
  RHO: 'g189449', // Rodos
  RIX: 'g274967', // Ryga
  RMI: 'g187807', // Rimini
  RMO: 'g294455', // Kiszyniów
  RVN: 'g189922', // Rovaniemi
  SCN: 'g187396', // Saarbrücken
  SCQ: 'g187508', // Santiago de Compostela
  SDR: 'g187484', // Santander
  SHJ: 'g298064', // Sharjah
  SJJ: 'g294450', // Sarajewo
  SKG: 'g189473', // Saloniki
  SNN: 'g186621', // Shannon
  SOF: 'g294452', // Sofia
  SSH: 'g297555', // Sharm el Sheikh
  STN: 'g186338', // Londyn
  STR: 'g187291', // Stuttgart
  SUF: 'g651981', // Lamezia
  SVQ: 'g187443', // Sewilla
  SZG: 'g190441', // Salzburg
  SZZ: 'g274736', // Szczecin
  TFS: 'g187479', // Teneryfa
  TGD: 'g304088', // Podgorica
  TIA: 'g294446', // Tirana
  TLL: 'g274958', // Tallinn
  TLS: 'g187175', // Tuluza
  TLV: 'g293984', // Tel Awiw
  TNG: 'g293737', // Tanger
  TPS: 'g494955', // Trapani
  TRF: 'g226938', // Sandefjord
  TRN: 'g187855', // Turyn
  TRS: 'g187813', // Triest
  TSF: 'g187870', // Wenecja
  TTU: 'g295397', // Tetuan
  VCE: 'g187870', // Wenecja
  VIE: 'g190454', // Wiedeń
  VIT: 'g187458', // Vitoria-Gasteiz
  VLC: 'g187529', // Walencja
  VNO: 'g274951', // Vilnius
  VRN: 'g187871', // Werona
  VST: 'g189852', // Sztokholm
  VXO: 'g189849', // Växjö
  WAW: 'g274856', // Warsaw
  WMI: 'g274856', // Warszawa
  ZAD: 'g295374', // Zadar
  ZAG: 'g294454', // Zagrzeb
  ZAZ: 'g187448', // Saragossa
  ZTH: 'g189462', // Zakintos
};
