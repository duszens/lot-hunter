/**
 * Lotnisko (IATA) → identyfikator miasta w TripAdvisorze, używany przez Xotelo do listy hoteli.
 * Każdy wpis sprawdzony 2026-11-18: hotele z listy leżą w promieniu kilkudziesięciu km od lotniska
 * i w mieście, do którego kierunek prowadzi (np. TSF → Wenecja, SNN → Limerick).
 * Nowy kierunek bez wpisu dostaje tylko linki do wyszukiwarek hoteli.
 */
export const HOTEL_GEO: Record<string, string> = {
  AAR: 'g189530', // Aarhus
  ABZ: 'g186487', // Aberdeen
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
  BFS: 'g186470', // Belfast
  BGY: 'g187830', // Bergamo
  BHX: 'g186402', // Birmingham
  BLQ: 'g187801', // Bolonia
  BOH: 'g186262', // Bournemouth
  BOJ: 'g635766', // Burgas
  BRI: 'g187874', // Bari
  BRS: 'g186220', // Bristol
  BSL: 'g188049', // Basel
  BUD: 'g274887', // Budapeszt
  BVA: 'g187147', // Paryż
  CAG: 'g187881', // Cagliari
  CDT: 'g187522', // Castellon
  CFU: 'g189458', // Korfu
  CHQ: 'g189415', // Chania
  CIA: 'g187791', // Rzym
  CPH: 'g189541', // Copenhagen
  CRL: 'g188646', // Charleroi
  CTA: 'g187888', // Katania
  DBV: 'g295371', // Dubrovnik
  DTM: 'g187372', // Dortmund
  DUB: 'g186605', // Dublin
  EDI: 'g186525', // Edynburg
  EIN: 'g188582', // Eindhoven
  EMA: 'g186356', // East Midlands
  FAO: 'g189116', // Faro
  FCO: 'g187791', // Rzym
  FMM: 'g198464', // Memmingen
  FNC: 'g189167', // Funchal
  FUE: 'g187467', // Fuerteventura
  GDN: 'g274725', // Gdańsk
  GLA: 'g186534', // Glasgow
  GOT: 'g189894', // Gothenburg
  GRO: 'g187499', // Girona
  GVA: 'g188057', // Geneva
  IST: 'g293974', // Istanbul
  KEF: 'g189970', // Reykjavik
  KUT: 'g815359', // Kutaisi
  LBA: 'g186411', // Leeds
  LCA: 'g190379', // Larnaca
  LDE: 'g187171', // Lourdes
  LIS: 'g189158', // Lizbona
  LPA: 'g187472', // Gran Canaria
  LPL: 'g186337', // Liverpool
  LTN: 'g186338', // Londyn
  MAD: 'g187514', // Madryt
  MAN: 'g187069', // Manchester
  MLA: 'g190311', // Malta
  MRS: 'g187253', // Marsylia
  MXP: 'g187849', // Mediolan
  NAP: 'g187785', // Neapol
  NCL: 'g186394', // Newcastle
  OLB: 'g187883', // Olbia
  OPO: 'g189180', // Porto
  OSL: 'g190479', // Oslo
  PEG: 'g187907', // Perugia
  PFO: 'g190384', // Pafos
  PMI: 'g187463', // Palma
  PMO: 'g187890', // Palermo
  PRG: 'g274707', // Praga
  PSA: 'g187899', // Piza
  PSR: 'g187770', // Pescara
  RAK: 'g293734', // Marrakesz
  RBA: 'g293736', // Rabat
  REG: 'g187777', // Reggio Calabria
  RHO: 'g189449', // Rodos
  RIX: 'g274967', // Ryga
  RMI: 'g187807', // Rimini
  SHJ: 'g298064', // Sharjah
  SKG: 'g189473', // Saloniki
  SNN: 'g186621', // Shannon
  SOF: 'g294452', // Sofia
  SSH: 'g297555', // Sharm el Sheikh
  STN: 'g186338', // Londyn
  SUF: 'g651981', // Lamezia
  SVQ: 'g187443', // Sewilla
  SZZ: 'g274736', // Szczecin
  TFS: 'g187479', // Teneryfa
  TGD: 'g304088', // Podgorica
  TIA: 'g294446', // Tirana
  TLS: 'g187175', // Tuluza
  TNG: 'g293737', // Tanger
  TPS: 'g494955', // Trapani
  TRF: 'g226938', // Sandefjord
  TRN: 'g187855', // Turyn
  TRS: 'g187813', // Triest
  TSF: 'g187870', // Wenecja
  VCE: 'g187870', // Wenecja
  VIE: 'g190454', // Wiedeń
  VLC: 'g187529', // Walencja
  VNO: 'g274951', // Vilnius
  WAW: 'g274856', // Warsaw
  ZAD: 'g295374', // Zadar
};
