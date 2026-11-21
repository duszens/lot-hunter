/**
 * Z lotniska do miasta: komunikacja publiczna, autobusy lotniskowe i taksówki dla kierunków Lot Huntera.
 * Ceny biletów w jedną stronę za osobę (dorosły), w walucie kraju lotniska, orientacyjnie (stan 2025/2026).
 * Przewoźnicy zmieniają ceny i rozkłady — na stronie zawsze jest link do trasy w Google Maps.
 *
 * Taksówka bez stałej stawki jest szacowana z odległości i poziomu cen w kraju (transferOptions).
 */
import { COUNTRY_CURRENCY } from './currency.ts';
import { PRICE_LEVEL } from './price-levels.ts';

export type TransferMode = 'train' | 'metro' | 'tram' | 'bus' | 'coach' | 'ferry' | 'taxi';

/** [środek, nazwa (linia/przewoźnik), dokąd, minuty, cena (waluta lokalna; null = brak danych), szer., dł. przystanku] */
type OptionTuple = [TransferMode, string, string | null, number, number | null, number?, number?];
/** [cel podróży (centrum), szer., dł., opcje] */
type AirportTuple = [string, number, number, OptionTuple[]];

export const TRANSFERS_ASOF = '2025/2026';

const T: Record<string, AirportTuple> = {
  AAR: ['Aarhus, centrum', 56.1504, 10.2045, [['coach', 'Autobus lotniskowy 925X', 'Aarhus Rutebilstation', 50, 120]]],
  ABZ: ['Aberdeen, Union Street', 57.1459, -2.0985, [['bus', 'Stagecoach Jet 727', 'Union Square', 30, 4.3]]],
  ACE: ['Arrecife', 28.9630, -13.5477, [
    ['bus', 'Arrecife Bus 22/23', 'Arrecife, centrum', 15, 1.4],
    ['bus', 'Linia 161', 'Puerto del Carmen', 20, 1.6, 28.9223, -13.6655],
  ]],
  AGA: ['Agadir, centrum', 30.4202, -9.5982, [
    ['bus', 'Autobus 37 (przesiadka w Inezgane)', 'Inezgane', 40, 6, 30.3557, -9.5375],
    ['taxi', 'Taksówka (stała stawka)', null, 30, 250],
  ]],
  AGP: ['Málaga, centrum', 36.7190, -4.4200, [
    ['train', 'Cercanías C1', 'Málaga Centro-Alameda', 12, 1.8],
    ['bus', 'Autobus A Express', 'Paseo del Parque', 20, 4, 36.7194, -4.4153],
  ]],
  AHO: ['Alghero, stare miasto', 40.5580, 8.3190, [['bus', 'ARST', 'Alghero, Via Catalogna', 20, 1]]],
  ALC: ['Alicante, centrum', 38.3452, -0.4810, [['bus', 'Autobus C-6', 'Plaza Puerta del Mar', 25, 3.85]]],
  AMS: ['Amsterdam Centraal', 52.3791, 4.9003, [
    ['train', 'Pociąg NS', 'Amsterdam Centraal', 15, 6.2],
    ['bus', 'Autobus 397', 'Leidseplein', 30, 6.5, 52.3641, 4.8828],
  ]],
  AOI: ['Ankona, centrum', 43.6170, 13.5180, [['train', 'Pociąg z Falconara Aeroporto', 'Ancona', 15, 2.2]]],
  ARN: ['Sztokholm, T-Centralen', 59.3310, 18.0590, [
    ['train', 'Arlanda Express', 'Stockholm Central', 18, 340],
    ['train', 'Pociąg SL (z opłatą lotniskową)', 'Stockholm City', 40, 175],
    ['coach', 'Flygbussarna', 'Cityterminalen', 45, 129],
  ]],
  ATH: ['Ateny, Syntagma', 37.9755, 23.7348, [
    ['metro', 'Metro linia 3', 'Syntagma', 40, 9],
    ['bus', 'Autobus X95', 'Syntagma', 60, 5.5],
    ['taxi', 'Taksówka (stała stawka w dzień)', null, 40, 40],
  ]],
  AYT: ['Antalya, Kaleiçi', 36.8841, 30.7056, [
    ['tram', 'Tramwaj T1A (AntRay)', 'İsmetpaşa', 45, 42],
    ['bus', 'Autobus 600', 'Kaleiçi', 50, 40],
  ]],
  BBU: ['Bukareszt, Piața Universității', 44.4355, 26.1025, [['bus', 'Autobus 131', 'Piața Romană', 35, 3, 44.4466, 26.0980]]],
  BCN: ['Barcelona, Plaça de Catalunya', 41.3870, 2.1700, [
    ['coach', 'Aerobús', 'Plaça de Catalunya', 35, 7.25],
    ['train', 'Rodalies R2 Nord', 'Passeig de Gràcia', 25, 5.15, 41.3917, 2.1650],
    ['metro', 'Metro L9 Sud (bilet lotniskowy)', 'Zona Universitària', 35, 5.7, 41.3845, 2.1124],
  ]],
  BDS: ['Brindisi, centrum', 40.6380, 17.9460, [['bus', 'Autobus STP', 'Brindisi, dworzec', 20, 1.1, 40.6333, 17.9400]]],
  BEG: ['Belgrad, Knez Mihailova', 44.8176, 20.4569, [
    ['bus', 'Autobus 72 (komunikacja bezpłatna)', 'Zeleni venac', 35, 0, 44.8136, 20.4590],
    ['bus', 'Minibus A1', 'Slavija', 30, 400, 44.8027, 20.4664],
  ]],
  BEM: ['Beni Mellal, centrum', 32.3373, -6.3498, [['taxi', 'Taksówka', null, 20, 150]]],
  BER: ['Berlin, Mitte', 52.5200, 13.4050, [
    ['train', 'FEX Airport Express (bilet ABC)', 'Berlin Hauptbahnhof', 30, 5, 52.5251, 13.3694],
    ['train', 'S-Bahn S9 (bilet ABC)', 'Alexanderplatz', 40, 5, 52.5219, 13.4132],
  ]],
  BFS: ['Belfast, centrum', 54.5964, -5.9301, [['coach', 'Airport Express 300', 'Europa Bus Centre', 40, 9.5, 54.5952, -5.9375]]],
  BGY: ['Bergamo, centrum', 45.6950, 9.6700, [
    ['bus', 'Airport Bus linia 1', 'Bergamo, Porta Nuova', 20, 3],
    ['coach', 'Autobus do Mediolanu (Orio Shuttle, Terravision)', 'Milano Centrale', 60, 10, 45.4861, 9.2045],
  ]],
  BHX: ['Birmingham, centrum', 52.4778, -1.8990, [['train', 'Pociąg z Birmingham International', 'Birmingham New Street', 12, 4.7]]],
  BIO: ['Bilbao, centrum', 43.2630, -2.9350, [['bus', 'Bizkaibus A3247', 'Plaza Moyúa', 20, 3, 43.2632, -2.9353]]],
  BIQ: ['Biarritz, centrum', 43.4832, -1.5586, [['bus', 'Chronoplus linia 3', 'Biarritz, Mairie', 15, 1.2]]],
  BLQ: ['Bolonia, centrum', 44.4940, 11.3430, [['train', 'Marconi Express', 'Bologna Centrale', 7, 12.8, 44.5059, 11.3431]]],
  BOH: ['Bournemouth, centrum', 50.7200, -1.8800, []],
  BOJ: ['Burgas, centrum', 42.4960, 27.4720, [['bus', 'Autobus 15', 'Burgas, centrum', 20, 1]]],
  BRE: ['Brema, Hauptbahnhof', 53.0830, 8.8130, [['tram', 'Tramwaj 6', 'Bremen Hauptbahnhof', 17, 3.2]]],
  BRI: ['Bari, centrum', 41.1180, 16.8690, [['train', 'Pociąg Ferrotramviaria', 'Bari Centrale', 20, 5.2]]],
  BRQ: ['Brno, centrum', 49.1910, 16.6130, [['bus', 'Autobus E76', 'Brno hlavní nádraží', 20, 30]]],
  BRS: ['Bristol, centrum', 51.4550, -2.5880, [['coach', 'A1 Airport Flyer', 'Bristol Temple Meads', 30, 10, 51.4491, -2.5813]]],
  BSL: ['Bazylea, dworzec SBB', 47.5476, 7.5897, [['bus', 'Autobus 50', 'Basel SBB', 20, 5.2]]],
  BTS: ['Bratysława, stare miasto', 48.1440, 17.1080, [['bus', 'Autobus 61', 'Hlavná stanica', 30, 1.2, 48.1588, 17.1063]]],
  BUD: ['Budapeszt, Deák Ferenc tér', 47.4979, 19.0540, [['bus', 'Autobus 100E', 'Deák Ferenc tér', 35, 2200]]],
  BVA: ['Paryż, Porte Maillot', 48.8781, 2.2829, [['coach', 'Shuttle Beauvais', 'Paris Porte Maillot', 75, 17]]],
  BZG: ['Bydgoszcz, centrum', 53.1235, 18.0084, [['bus', 'Autobus 80', 'Bydgoszcz, centrum', 20, 4]]],
  BZR: ['Béziers, centrum', 43.3430, 3.2150, [['bus', 'Autobus lotniskowy', 'Béziers, dworzec', 20, 5, 43.3360, 3.2190]]],
  CAG: ['Cagliari, centrum', 39.2170, 9.1100, [['train', 'Pociąg z Elmas Aeroporto', 'Cagliari', 7, 1.3, 39.2167, 9.1069]]],
  CCF: ['Carcassonne, centrum', 43.2120, 2.3530, [['bus', 'Autobus lotniskowy', 'Carcassonne, dworzec', 20, 5, 43.2181, 2.3517]]],
  CDG: ['Paryż, Châtelet', 48.8610, 2.3470, [
    ['train', 'RER B', 'Châtelet – Les Halles', 35, 13],
    ['bus', 'Roissybus', 'Opéra', 70, 16.6, 48.8708, 2.3317],
    ['taxi', 'Taksówka (stała stawka, prawy brzeg)', null, 45, 56],
  ]],
  CDT: ['Castellón, centrum', 39.9860, -0.0510, [['coach', 'Autobus lotniskowy', 'Castellón, centrum', 45, null]]],
  CFU: ['Korfu, centrum', 39.6210, 19.9190, [['bus', 'Autobus 15', 'Plac San Rocco', 15, 1.7]]],
  CGN: ['Kolonia, katedra', 50.9413, 6.9583, [['train', 'S-Bahn S19 / RE', 'Köln Hauptbahnhof', 15, 3.3]]],
  CHQ: ['Chania, stare miasto', 35.5140, 24.0180, [['bus', 'KTEL', 'Chania, dworzec autobusowy', 30, 2.5, 35.5116, 24.0145]]],
  CIA: ['Rzym, Termini', 41.9010, 12.5010, [
    ['coach', 'Terravision / SIT', 'Roma Termini', 40, 6],
    ['taxi', 'Taksówka (stała stawka do centrum)', null, 35, 40],
  ]],
  CLJ: ['Kluż-Napoka, centrum', 46.7700, 23.5900, [['bus', 'Autobus 5', 'Piața Unirii', 30, 3]]],
  CPH: ['Kopenhaga, Rådhuspladsen', 55.6761, 12.5683, [
    ['metro', 'Metro M2', 'Kongens Nytorv', 15, 36, 55.6795, 12.5852],
    ['train', 'Pociąg DSB', 'København H', 13, 36, 55.6727, 12.5647],
  ]],
  CRL: ['Bruksela, Grand-Place', 50.8467, 4.3525, [
    ['coach', 'Flibco', 'Bruxelles-Midi', 50, 17.5, 50.8358, 4.3360],
    ['train', 'Autobus TEC A + pociąg (bilet łączony)', 'Bruxelles-Central', 75, 8, 50.8456, 4.3570],
  ]],
  CRV: ['Crotone, centrum', 39.0810, 17.1270, []],
  CTA: ['Katania, centrum', 37.5030, 15.0870, [
    ['bus', 'Alibus', 'Via Etnea', 25, 4],
    ['train', 'Autobus do stacji Catania Aeroporto Fontanarossa + pociąg (bilet łączony)', 'Catania Centrale', 25, 3.3, 37.5068, 15.1007],
  ]],
  CWL: ['Cardiff, centrum', 51.4760, -3.1790, [
    ['bus', 'TrawsCymru T9', 'Cardiff Central', 45, 5],
    ['train', 'Autobus do Rhoose + pociąg', 'Cardiff Central', 50, 4.5],
  ]],
  DBV: ['Dubrownik, Brama Pile', 42.6420, 18.1060, [['coach', 'Autobus lotniskowy (Platanus)', 'Brama Pile', 30, 10]]],
  DTM: ['Dortmund, Hauptbahnhof', 51.5180, 7.4590, [
    ['coach', 'AirportExpress', 'Dortmund Hauptbahnhof', 25, 10],
    ['bus', 'Autobus 440 + U-Bahn', 'Dortmund Hauptbahnhof', 40, 3.5],
  ]],
  DUB: ['Dublin, O’Connell Street', 53.3498, -6.2603, [
    ['coach', 'Dublin Express / Aircoach', 'O’Connell Street', 30, 10],
    ['bus', 'Dublin Bus 16 / 41', 'O’Connell Street', 45, 2.6],
    ['taxi', 'Taksówka', null, 30, 30],
  ]],
  DUS: ['Düsseldorf, stare miasto', 51.2260, 6.7730, [['train', 'S-Bahn S11 / RE', 'Düsseldorf Hauptbahnhof', 12, 3.3, 51.2200, 6.7940]]],
  EDI: ['Edynburg, Princes Street', 55.9520, -3.1960, [
    ['tram', 'Tramwaj', 'Princes Street', 35, 7.5],
    ['bus', 'Airlink 100', 'Waverley Bridge', 30, 5.5, 55.9516, -3.1913],
  ]],
  EIN: ['Eindhoven, dworzec', 51.4430, 5.4800, [['bus', 'Autobus 400 / 401', 'Eindhoven Centraal', 25, 4.5]]],
  EMA: ['Nottingham, centrum', 52.9540, -1.1580, [
    ['bus', 'Skylink', 'Nottingham, Friar Lane', 60, 8.5],
    ['bus', 'Skylink', 'Derby, dworzec autobusowy', 40, 7, 52.9205, -1.4730],
  ]],
  ESU: ['As-Sawira, medina', 31.5120, -9.7700, [['taxi', 'Taksówka (stała stawka)', null, 25, 150]]],
  EVN: ['Erywań, plac Republiki', 40.1777, 44.5126, [
    ['bus', 'Autobus 201', 'Erywań, centrum', 30, 300],
    ['taxi', 'Taksówka (aplikacja)', null, 20, 3000],
  ]],
  EXT: ['Exeter, centrum', 50.7250, -3.5270, [['bus', 'Stagecoach 56', 'Exeter, dworzec autobusowy', 30, 3]]],
  FAO: ['Faro, centrum', 37.0170, -7.9350, [['bus', 'Próximo 16', 'Faro, centrum', 20, 2.35]]],
  FCO: ['Rzym, Termini', 41.9010, 12.5010, [
    ['train', 'Leonardo Express', 'Roma Termini', 32, 14],
    ['coach', 'Autobus (Terravision, SIT)', 'Roma Termini', 55, 7],
    ['taxi', 'Taksówka (stała stawka do centrum)', null, 45, 55],
  ]],
  FDH: ['Friedrichshafen, centrum', 47.6530, 9.4790, [['train', 'Pociąg z Friedrichshafen Flughafen', 'Friedrichshafen Stadt', 7, 2.7]]],
  FEZ: ['Fez, medina (Bab Boujloud)', 34.0620, -4.9830, [
    ['bus', 'Autobus 16', 'Fès, dworzec kolejowy', 25, 4, 34.0476, -4.9952],
    ['taxi', 'Taksówka (stała stawka)', null, 25, 150],
  ]],
  FKB: ['Karlsruhe, centrum', 49.0090, 8.4040, [
    ['bus', 'Autobus 205 + pociąg', 'Karlsruhe Hauptbahnhof', 60, 8, 48.9935, 8.4020],
    ['bus', 'Autobus 205', 'Baden-Baden, dworzec', 20, 3, 48.7900, 8.1910],
  ]],
  FMM: ['Memmingen, centrum', 47.9850, 10.1810, [
    ['bus', 'Autobus 810 / 811', 'Memmingen, dworzec', 15, 2.8],
    ['coach', 'Allgäu Airport Express', 'München Hauptbahnhof', 100, 17, 48.1403, 11.5584],
  ]],
  FMO: ['Münster, centrum', 51.9570, 7.6350, [['bus', 'Schnellbus S50', 'Münster Hauptbahnhof', 30, 7, 51.9566, 7.6352]]],
  FNC: ['Funchal, centrum', 32.6480, -16.9080, [['coach', 'Aerobus SAM', 'Funchal, centrum', 30, 5]]],
  FNI: ['Nîmes, centrum', 43.8360, 4.3600, [['bus', 'Autobus lotniskowy', 'Nîmes, dworzec', 25, 6.2, 43.8328, 4.3657]]],
  FRA: ['Frankfurt, Römer', 50.1105, 8.6821, [['train', 'S-Bahn S8 / S9', 'Hauptwache', 15, 6.3, 50.1140, 8.6787]]],
  FSC: ['Porto-Vecchio', 41.5910, 9.2790, [['taxi', 'Taksówka', null, 30, 70]]],
  FUE: ['Puerto del Rosario', 28.5000, -13.8620, [
    ['bus', 'Tiadhe linia 3', 'Puerto del Rosario', 15, 1.4],
    ['bus', 'Tiadhe linia 3', 'Caleta de Fuste', 15, 1.4, 28.3955, -13.8573],
  ]],
  GDN: ['Gdańsk, Długi Targ', 54.3486, 18.6533, [
    ['train', 'PKM + SKM', 'Gdańsk Główny', 35, 6, 54.3559, 18.6439],
    ['bus', 'Autobus 210', 'Gdańsk Główny', 35, 4.8, 54.3559, 18.6439],
  ]],
  GLA: ['Glasgow, centrum', 55.8610, -4.2510, [['coach', 'Glasgow Airport Express 500', 'Buchanan Bus Station', 25, 10, 55.8650, -4.2510]]],
  GOA: ['Genua, centrum', 44.4070, 8.9340, [['bus', 'Volabus', 'Genova Brignole', 30, 6, 44.4073, 8.9466]]],
  GOT: ['Göteborg, centrum', 57.7080, 11.9730, [['coach', 'Flygbussarna', 'Nils Ericson Terminalen', 30, 129]]],
  GRO: ['Girona, stare miasto', 41.9840, 2.8230, [
    ['bus', 'Sagalés', 'Girona, dworzec', 25, 2.75, 41.9792, 2.8170],
    ['coach', 'Sagalés do Barcelony', 'Barcelona Nord', 75, 18, 41.3949, 2.1832],
  ]],
  GVA: ['Genewa, Cornavin', 46.2100, 6.1420, [['train', 'Pociąg (darmowy bilet z hali przylotów)', 'Genève-Cornavin', 7, 0]]],
  GZP: ['Alanya, centrum', 36.5440, 31.9990, [['coach', 'Havaş', 'Alanya, centrum', 45, 200]]],
  HAM: ['Hamburg, Hauptbahnhof', 53.5530, 10.0060, [['train', 'S-Bahn S1', 'Hamburg Hauptbahnhof', 25, 3.9]]],
  HEL: ['Helsinki, centrum', 60.1700, 24.9410, [['train', 'Pociąg I / P', 'Helsinki Central', 30, 4.1]]],
  HER: ['Heraklion, centrum', 35.3390, 25.1330, [['bus', 'Autobus 78', 'Plac Eleftherias', 20, 1.2]]],
  HHN: ['Frankfurt, Hauptbahnhof', 50.1070, 8.6630, [['coach', 'Flibco / Hahn Express', 'Frankfurt Hauptbahnhof', 105, 17]]],
  HRG: ['Hurghada, centrum', 27.2570, 33.8120, [['taxi', 'Taksówka', null, 20, 300]]],
  IAS: ['Jassy, centrum', 47.1650, 27.5810, [['bus', 'Autobus 50', 'Piața Unirii', 25, 3]]],
  IBZ: ['Ibiza, port', 38.9090, 1.4330, [['bus', 'Autobus L10', 'Ibiza, port', 20, 3.6]]],
  ICN: ['Seul, dworzec Seoul Station', 37.5550, 126.9710, [
    ['train', 'AREX Express', 'Seoul Station', 43, 11000],
    ['train', 'AREX (wszystkie stacje)', 'Seoul Station', 60, 4450],
  ]],
  IST: ['Stambuł, Taksim', 41.0370, 28.9850, [
    ['coach', 'Havaist', 'Taksim', 90, 255],
    ['metro', 'Metro M11 (do Gayrettepe, dalej M2 do Taksim)', 'Gayrettepe', 35, 42, 41.0680, 29.0080],
  ]],
  KEF: ['Reykjavík, centrum', 64.1460, -21.9420, [['coach', 'Flybus', 'BSÍ', 45, 4500, 64.1376, -21.9367]]],
  KIR: ['Killarney, centrum', 52.0590, -9.5050, [
    ['train', 'Pociąg z Farranfore (1 km pieszo)', 'Killarney', 20, 5],
    ['taxi', 'Taksówka', null, 20, 35],
  ]],
  KUN: ['Kowno, stare miasto', 54.8970, 23.8860, [['bus', 'Autobus 29G', 'Kowno, centrum', 30, 1]]],
  KUT: ['Kutaisi, centrum', 42.2710, 42.7050, [
    ['bus', 'Marszrutka', 'Kutaisi, centrum', 30, 5],
    ['coach', 'Georgian Bus', 'Tbilisi, plac Wolności', 240, 25, 41.6934, 44.8015],
  ]],
  LBA: ['Leeds, centrum', 53.7970, -1.5440, [['bus', 'Flyer A1', 'Leeds, dworzec autobusowy', 40, 3]]],
  LBC: ['Lubeka, stare miasto', 53.8660, 10.6870, [
    ['train', 'Pociąg z Lübeck Flughafen', 'Lübeck Hauptbahnhof', 8, 2.5, 53.8673, 10.6698],
    ['train', 'Pociąg z przesiadką w Lubece', 'Hamburg Hauptbahnhof', 75, 17, 53.5530, 10.0060],
  ]],
  LCA: ['Larnaka, centrum', 34.9170, 33.6360, [
    ['bus', 'Autobus 425', 'Larnaka, Finikoudes', 25, 2],
    ['coach', 'Autobus międzymiastowy', 'Nikozja', 50, 5, 35.1725, 33.3617],
  ]],
  LCJ: ['Łódź, Piotrkowska', 51.7680, 19.4570, [['bus', 'Autobus 65A / 65B', 'Łódź Kaliska', 20, 4.4, 51.7570, 19.4300]]],
  LDE: ['Lourdes, sanktuarium', 43.0970, -0.0580, [['taxi', 'Taksówka', null, 20, 30]]],
  LEI: ['Almería, centrum', 36.8380, -2.4640, [['bus', 'Autobus 30', 'Almería, centrum', 30, 1.05]]],
  LGW: ['Londyn, Trafalgar Square', 51.5074, -0.1278, [
    ['train', 'Southern / Thameslink', 'London Victoria', 35, 15, 51.4952, -0.1441],
    ['train', 'Gatwick Express', 'London Victoria', 30, 22.5, 51.4952, -0.1441],
    ['coach', 'National Express', 'Victoria Coach Station', 90, 10, 51.4925, -0.1494],
  ]],
  LIS: ['Lizbona, Baixa', 38.7100, -9.1390, [
    ['metro', 'Metro linia czerwona (z przesiadką)', 'Baixa-Chiado', 30, 2.35],
    ['taxi', 'Taksówka', null, 20, 15],
  ]],
  LJU: ['Lublana, Prešernov trg', 46.0514, 14.5060, [
    ['bus', 'Autobus Nomago', 'Ljubljana, dworzec autobusowy', 45, 4.1, 46.0580, 14.5100],
    ['coach', 'Shuttle (GoOpti i inni)', 'Ljubljana, centrum', 30, 9],
  ]],
  LNZ: ['Linz, centrum', 48.3060, 14.2860, [['bus', 'Autobus 601', 'Linz Hauptbahnhof', 20, 3.4, 48.2905, 14.2914]]],
  LPA: ['Las Palmas, San Telmo', 28.1000, -15.4140, [
    ['bus', 'Global linia 60', 'Las Palmas, San Telmo', 30, 2.95],
    ['bus', 'Global linia 66', 'Maspalomas, Faro', 40, 4.1, 27.7360, -15.5990],
  ]],
  LPL: ['Liverpool, centrum', 53.4050, -2.9830, [['bus', 'Autobus 500', 'Liverpool ONE', 30, 3]]],
  LTN: ['Londyn, Trafalgar Square', 51.5074, -0.1278, [
    ['train', 'Luton DART + Thameslink', 'St Pancras', 40, 20, 51.5317, -0.1263],
    ['coach', 'National Express / Green Line', 'Victoria Coach Station', 90, 10, 51.4925, -0.1494],
  ]],
  LUX: ['Luksemburg, centrum', 49.6116, 6.1319, [['bus', 'Autobus 16 (komunikacja bezpłatna)', 'Luxembourg, centrum', 20, 0]]],
  LUZ: ['Lublin, stare miasto', 51.2480, 22.5670, [['train', 'Pociąg z Lublin Airport', 'Lublin Główny', 15, 6, 51.2316, 22.5660]]],
  MAD: ['Madryt, Puerta del Sol', 40.4169, -3.7035, [
    ['bus', 'Exprés Aeropuerto', 'Cibeles / Atocha', 40, 5, 40.4193, -3.6931],
    ['metro', 'Metro linia 8 (z dopłatą)', 'Nuevos Ministerios', 15, 5, 40.4459, -3.6918],
    ['train', 'Cercanías C1', 'Atocha', 25, 2.6, 40.4065, -3.6893],
    ['taxi', 'Taksówka (stała stawka)', null, 30, 33],
  ]],
  MAH: ['Maó, centrum', 39.8880, 4.2650, [['bus', 'Autobus 10', 'Maó, dworzec autobusowy', 15, 2.65]]],
  MAN: ['Manchester, centrum', 53.4790, -2.2450, [
    ['train', 'Pociąg', 'Manchester Piccadilly', 20, 6, 53.4774, -2.2309],
    ['bus', 'Autobus 43 (Bee Network)', 'Manchester, centrum', 50, 2],
  ]],
  MLA: ['Valletta', 35.8980, 14.5130, [['bus', 'Autobus X4', 'Valletta', 25, 2.5]]],
  MME: ['Darlington, centrum', 54.5240, -1.5530, [['taxi', 'Taksówka', null, 20, 20]]],
  MRS: ['Marsylia, Stary Port', 43.2950, 5.3740, [
    ['coach', 'Navette', 'Marseille Saint-Charles', 25, 10.4, 43.3030, 5.3800],
    ['train', 'TER z Vitrolles Aéroport', 'Marseille Saint-Charles', 30, 5.3, 43.3030, 5.3800],
  ]],
  MUC: ['Monachium, Marienplatz', 48.1374, 11.5755, [
    ['train', 'S-Bahn S1 / S8', 'Marienplatz', 40, 13.9],
    ['coach', 'Lufthansa Express Bus', 'München Hauptbahnhof', 45, 13, 48.1403, 11.5584],
  ]],
  MXP: ['Mediolan, Duomo', 45.4642, 9.1900, [
    ['train', 'Malpensa Express', 'Milano Cadorna', 40, 14, 45.4685, 9.1758],
    ['coach', 'Autobus (Terravision, Malpensa Shuttle)', 'Milano Centrale', 50, 10, 45.4861, 9.2045],
  ]],
  NAP: ['Neapol, centrum', 40.8520, 14.2680, [['bus', 'Alibus', 'Piazza Garibaldi', 20, 5]]],
  NCL: ['Newcastle, centrum', 54.9740, -1.6130, [['metro', 'Metro', 'Monument', 25, 4]]],
  NDR: ['Nador, centrum', 35.1680, -2.9330, [['taxi', 'Taksówka', null, 30, 200]]],
  NOC: ['Knock, sanktuarium', 53.7910, -8.9180, [
    ['taxi', 'Taksówka', null, 20, 30],
    ['taxi', 'Taksówka do Westport', 'Westport', 60, 90, 53.8000, -9.5170],
  ]],
  NQY: ['Newquay, centrum', 50.4140, -5.0770, [['bus', 'Autobus 56', 'Newquay, centrum', 20, 3]]],
  NQZ: ['Astana, Bajterek', 51.1283, 71.4305, [
    ['bus', 'Autobus 10 / 12', 'Astana, centrum', 40, 100],
    ['taxi', 'Taksówka (aplikacja Yandex Go)', null, 25, 3000],
  ]],
  NRN: ['Düsseldorf, stare miasto', 51.2250, 6.7760, [['bus', 'Autobus SW1 + pociąg z Weeze', 'Düsseldorf Hauptbahnhof', 90, 20, 51.2200, 6.7940]]],
  NUE: ['Norymberga, stare miasto', 49.4540, 11.0780, [['metro', 'U-Bahn U2', 'Nürnberg Hauptbahnhof', 12, 3.7, 49.4460, 11.0820]]],
  NWI: ['Norwich, centrum', 52.6300, 1.2970, [['bus', 'Autobus 501', 'Norwich, centrum', 25, 3]]],
  OLB: ['Olbia, centrum', 40.9240, 9.5010, [['bus', 'Autobus 2 / 10', 'Olbia, centrum', 15, 1]]],
  OPO: ['Porto, Aliados', 41.1480, -8.6110, [['metro', 'Metro linia E', 'Trindade', 30, 2.85, 41.1523, -8.6093]]],
  ORK: ['Cork, centrum', 51.8980, -8.4710, [['bus', 'Autobus 226', 'Parnell Place', 25, 2]]],
  OSL: ['Oslo, dworzec centralny', 59.9110, 10.7500, [
    ['train', 'Flytoget', 'Oslo S', 20, 230],
    ['train', 'Pociąg Vy', 'Oslo S', 25, 135],
  ]],
  OTP: ['Bukareszt, Piața Universității', 44.4355, 26.1025, [
    ['bus', 'Autobus 783', 'Piața Unirii', 50, 3, 44.4268, 26.1025],
    ['train', 'Pociąg', 'Gara de Nord', 20, 6, 44.4463, 26.0749],
  ]],
  OUD: ['Wadżda, centrum', 34.6820, -1.9100, [['taxi', 'Taksówka', null, 20, 100]]],
  PAD: ['Paderborn, centrum', 51.7180, 8.7560, [['bus', 'Schnellbus S60', 'Paderborn Hauptbahnhof', 30, 6, 51.7128, 8.7426]]],
  PED: ['Pardubice, centrum', 50.0380, 15.7790, [
    ['bus', 'Trolejbus 88', 'Pardubice, centrum', 15, 30],
    ['train', 'Pociąg', 'Praha hlavní nádraží', 70, 200, 50.0832, 14.4353],
  ]],
  PEG: ['Perugia, centrum', 43.1120, 12.3890, [['bus', 'Autobus lotniskowy Airlink', 'Perugia, Piazza Partigiani', 30, 8]]],
  PFO: ['Pafos, port', 34.7570, 32.4080, [['bus', 'Autobus 612', 'Kato Pafos, port', 30, 2]]],
  PGF: ['Perpignan, centrum', 42.6980, 2.8950, [['bus', 'Autobus lotniskowy', 'Perpignan, centrum', 15, 1.3]]],
  PIK: ['Glasgow, centrum', 55.8610, -4.2510, [['train', 'ScotRail z Prestwick Airport', 'Glasgow Central', 45, 9, 55.8590, -4.2580]]],
  PMI: ['Palma, centrum', 39.5700, 2.6500, [['bus', 'EMT A1', 'Plaça d’Espanya', 20, 5, 39.5755, 2.6545]]],
  PMO: ['Palermo, centrum', 38.1160, 13.3610, [
    ['coach', 'Prestia e Comandè', 'Teatro Politeama', 50, 6.5, 38.1230, 13.3570],
    ['train', 'Pociąg Trinacria Express', 'Palermo Centrale', 60, 6.5, 38.1094, 13.3669],
  ]],
  POZ: ['Poznań, Stary Rynek', 52.4083, 16.9335, [['bus', 'Autobus 159', 'Poznań, Bałtyk', 25, 6, 52.4030, 16.9120]]],
  PRG: ['Praga, Rynek Staromiejski', 50.0870, 14.4210, [
    ['bus', 'Autobus 59 + metro A (bilet 90 min)', 'Můstek', 45, 46, 50.0835, 14.4241],
    ['coach', 'Airport Express (AE)', 'Praha hlavní nádraží', 35, 150, 50.0832, 14.4353],
  ]],
  PSA: ['Piza, dworzec centralny', 43.7085, 10.3986, [['train', 'Pisa Mover', 'Pisa Centrale', 5, 5.4]]],
  PSR: ['Pescara, centrum', 42.4650, 14.2150, [['bus', 'Autobus 38', 'Pescara Centrale', 20, 1.3]]],
  QSR: ['Salerno, centrum', 40.6800, 14.7660, [['coach', 'Autobus lotniskowy', 'Salerno, dworzec', 40, 4, 40.6750, 14.7720]]],
  RAK: ['Marrakesz, Dżami al-Fana', 31.6258, -7.9891, [
    ['bus', 'Autobus 19', 'Dżami al-Fana', 20, 30],
    ['taxi', 'Taksówka (stała stawka)', null, 15, 150],
  ]],
  RBA: ['Rabat, medina', 34.0200, -6.8360, [['taxi', 'Taksówka', null, 20, 150]]],
  REG: ['Reggio Calabria, centrum', 38.1110, 15.6470, [['bus', 'Autobus ATAM', 'Reggio Calabria Centrale', 15, 1.3]]],
  REU: ['Reus, centrum', 41.1550, 1.1070, [
    ['bus', 'Autobus lotniskowy', 'Reus, centrum', 15, 2.5],
    ['coach', 'Hispano Igualadina', 'Barcelona Sants', 75, 16, 41.3791, 2.1402],
  ]],
  RHO: ['Rodos, stare miasto', 36.4450, 28.2260, [['bus', 'KTEL', 'Rodos, centrum', 30, 2.6]]],
  RIX: ['Ryga, stare miasto', 56.9490, 24.1060, [['bus', 'Autobus 22', 'Ryga, centrum', 30, 2]]],
  RMI: ['Rimini, centrum', 44.0630, 12.5700, [['bus', 'Autobus 9', 'Rimini, dworzec', 20, 2.5]]],
  RMO: ['Kiszyniów, centrum', 47.0250, 28.8350, [['bus', 'Autobus 165 / trolejbus 30', 'Kiszyniów, centrum', 25, 6]]],
  RVN: ['Rovaniemi, centrum', 66.5030, 25.7290, [['bus', 'Airport bus', 'Rovaniemi, centrum', 15, 8.5]]],
  SCN: ['Saarbrücken, centrum', 49.2340, 6.9950, [['bus', 'Autobus R10', 'Saarbrücken Hauptbahnhof', 20, 3.3, 49.2412, 6.9910]]],
  SCQ: ['Santiago de Compostela, katedra', 42.8805, -8.5446, [['bus', 'Autobus lotniskowy (Empresa Freire)', 'Praza de Galicia', 20, 1, 42.8760, -8.5440]]],
  SDR: ['Santander, centrum', 43.4630, -3.8050, [['bus', 'Autobus lotniskowy', 'Santander, dworzec', 15, 3]]],
  SHJ: ['Szardża, centrum', 25.3570, 55.3910, [
    ['bus', 'Autobus 111', 'Szardża, centrum', 30, 5],
    ['taxi', 'Taksówka do Dubaju', 'Dubaj, Downtown', 45, 100, 25.1972, 55.2744],
  ]],
  SJJ: ['Sarajewo, Baščaršija', 43.8590, 18.4310, [['bus', 'Centrotrans Airport Shuttle', 'Baščaršija', 30, 5]]],
  SKG: ['Saloniki, plac Arystotelesa', 40.6320, 22.9400, [['bus', 'Autobus X1', 'Saloniki, centrum', 40, 1.8]]],
  SNN: ['Limerick, centrum', 52.6640, -8.6270, [['bus', 'Bus Éireann 51 / 343', 'Limerick, dworzec', 45, 6]]],
  SOF: ['Sofia, Serdika', 42.6977, 23.3219, [['metro', 'Metro M4', 'Serdika', 20, 0.8]]],
  SSH: ['Szarm el-Szejk, Naama Bay', 27.9120, 34.3290, [['taxi', 'Taksówka', null, 15, 500]]],
  STN: ['Londyn, Trafalgar Square', 51.5074, -0.1278, [
    ['train', 'Stansted Express', 'Liverpool Street', 50, 22.5, 51.5178, -0.0823],
    ['coach', 'National Express', 'Victoria Coach Station', 90, 12, 51.4925, -0.1494],
  ]],
  STR: ['Stuttgart, centrum', 48.7780, 9.1800, [['train', 'S-Bahn S2 / S3', 'Stuttgart Hauptbahnhof', 27, 3.9, 48.7840, 9.1820]]],
  SUF: ['Lamezia Terme, centrum', 38.9660, 16.3090, [['bus', 'Autobus lotniskowy', 'Lamezia Terme Centrale', 15, 1.5, 38.9050, 16.2560]]],
  SVG: ['Stavanger, centrum', 58.9700, 5.7331, [['coach', 'Flybussen', 'Stavanger, centrum', 30, 180]]],
  SVQ: ['Sewilla, centrum', 37.3890, -5.9920, [['bus', 'Autobus EA', 'Plaza de Armas', 35, 4, 37.3925, -6.0020]]],
  SZG: ['Salzburg, stare miasto', 47.8000, 13.0440, [['bus', 'Autobus 2', 'Salzburg Hauptbahnhof', 20, 3.1, 47.8128, 13.0455]]],
  SZZ: ['Szczecin, centrum', 53.4280, 14.5530, [
    ['train', 'Pociąg z Port Lotniczy Szczecin-Goleniów', 'Szczecin Główny', 45, 16, 53.4180, 14.5500],
    ['coach', 'Autobus lotniskowy', 'Szczecin Główny', 45, 35, 53.4180, 14.5500],
  ]],
  TAS: ['Taszkent, plac Amira Timura', 41.3111, 69.2797, [['taxi', 'Taksówka (aplikacja Yandex Go)', null, 20, 50000]]],
  TBS: ['Tbilisi, plac Wolności', 41.6934, 44.8015, [
    ['bus', 'Autobus 337', 'Plac Wolności', 40, 1],
    ['taxi', 'Taksówka (aplikacja Bolt)', null, 25, 35],
  ]],
  TFS: ['Los Cristianos', 28.0520, -16.7160, [
    ['bus', 'TITSA 111 / 450', 'Los Cristianos', 20, 2.4],
    ['bus', 'TITSA 111', 'Santa Cruz de Tenerife', 60, 8, 28.4670, -16.2510],
  ]],
  TGD: ['Podgorica, centrum', 42.4410, 19.2630, [['taxi', 'Taksówka', null, 15, 15]]],
  TIA: ['Tirana, plac Skanderbega', 41.3275, 19.8187, [['bus', 'Rinas Express', 'Tirana, centrum', 30, 400]]],
  TLL: ['Tallinn, stare miasto', 59.4370, 24.7450, [['tram', 'Tramwaj 4', 'Tallinn, centrum', 15, 2]]],
  TLS: ['Tuluza, Capitole', 43.6045, 1.4440, [
    ['tram', 'Tramwaj T2 + metro', 'Capitole', 40, 1.9],
    ['coach', 'Navette Aéroport', 'Toulouse Matabiau', 25, 9, 43.6110, 1.4535],
  ]],
  TLV: ['Tel Awiw, centrum', 32.0800, 34.7810, [['train', 'Pociąg', 'Tel Aviv HaShalom', 15, 9, 32.0731, 34.7930]]],
  TNG: ['Tanger, medina', 35.7800, -5.8130, [['taxi', 'Taksówka (stała stawka)', null, 25, 150]]],
  TPS: ['Trapani, centrum', 38.0170, 12.5130, [
    ['bus', 'AST', 'Trapani, port', 20, 4.9],
    ['coach', 'Segesta', 'Palermo, centrum', 90, 10, 38.1160, 13.3610],
  ]],
  TRF: ['Sandefjord, centrum', 59.1310, 10.2160, [
    ['bus', 'Autobus do stacji Torp + pociąg', 'Sandefjord', 15, 60],
    ['coach', 'Torp-Ekspressen', 'Oslo, dworzec autobusowy', 105, 299, 59.9110, 10.7560],
  ]],
  TRN: ['Turyn, centrum', 45.0710, 7.6860, [
    ['train', 'Pociąg SFM A', 'Torino Porta Susa', 30, 3.7, 45.0718, 7.6656],
    ['coach', 'Autobus SADEM', 'Torino Porta Nuova', 45, 8, 45.0620, 7.6780],
  ]],
  TRS: ['Triest, centrum', 45.6500, 13.7720, [['train', 'Pociąg z Trieste Airport', 'Trieste Centrale', 35, 4.65, 45.6570, 13.7720]]],
  TSF: ['Wenecja, Piazzale Roma', 45.4380, 12.3190, [
    ['coach', 'Barzi / ATVO', 'Venezia Piazzale Roma', 70, 12],
    ['bus', 'MOM 6', 'Treviso, dworzec', 20, 1.5, 45.6590, 12.2450],
  ]],
  TTU: ['Tetuan, medina', 35.5720, -5.3680, [['taxi', 'Taksówka', null, 15, 100]]],
  VCE: ['Wenecja, Piazzale Roma', 45.4380, 12.3190, [
    ['bus', 'Aerobus ACTV / ATVO', 'Venezia Piazzale Roma', 25, 10],
    ['ferry', 'Tramwaj wodny Alilaguna', 'San Marco', 75, 15, 45.4330, 12.3390],
  ]],
  VIE: ['Wiedeń, Stephansplatz', 48.2085, 16.3730, [
    ['train', 'S-Bahn S7 / Railjet', 'Wien Hauptbahnhof', 20, 4.4, 48.1850, 16.3760],
    ['train', 'City Airport Train (CAT)', 'Wien Mitte', 16, 14.9, 48.2063, 16.3847],
  ]],
  VIT: ['Vitoria-Gasteiz, centrum', 42.8460, -2.6720, [['bus', 'Autobus lotniskowy', 'Vitoria-Gasteiz, centrum', 20, 3]]],
  VLC: ['Walencja, centrum', 39.4700, -0.3760, [['metro', 'Metro 3 / 5', 'Xàtiva', 25, 5, 39.4670, -0.3770]]],
  VNO: ['Wilno, stare miasto', 54.6870, 25.2800, [
    ['train', 'Pociąg', 'Vilnius, dworzec', 7, 1, 54.6700, 25.2840],
    ['bus', 'Autobus 1 / 2', 'Wilno, centrum', 25, 1],
  ]],
  VRN: ['Werona, Arena', 45.4390, 10.9940, [['bus', 'Aerobus', 'Verona Porta Nuova', 15, 7, 45.4290, 10.9820]]],
  VST: ['Sztokholm, T-Centralen', 59.3310, 18.0590, [['coach', 'Flygbussarna', 'Cityterminalen', 90, 169]]],
  VXO: ['Växjö, centrum', 56.8790, 14.8060, [['bus', 'Autobus lotniskowy', 'Växjö, centrum', 15, 35]]],
  WAW: ['Warszawa, centrum', 52.2310, 21.0060, [
    ['train', 'SKM S2 / S3', 'Warszawa Śródmieście', 25, 4.4],
    ['bus', 'Autobus 175', 'Warszawa, centrum', 35, 4.4],
  ]],
  WMI: ['Warszawa, centrum', 52.2310, 21.0060, [
    ['coach', 'Modlinbus', 'Warszawa, Pałac Kultury', 50, 39],
    ['train', 'Autobus KM + pociąg z Modlina', 'Warszawa Centralna', 60, 21, 52.2289, 21.0034],
  ]],
  ZAD: ['Zadar, stare miasto', 44.1150, 15.2250, [['bus', 'Liburnija', 'Zadar, stare miasto', 15, 5]]],
  ZAG: ['Zagrzeb, centrum', 45.8130, 15.9770, [['coach', 'Pleso prijevoz', 'Zagreb, dworzec autobusowy', 30, 8, 45.8040, 15.9940]]],
  ZAZ: ['Saragossa, centrum', 41.6490, -0.8890, [['bus', 'Autobus 501', 'Saragossa, centrum', 30, 1.85]]],
  ZRH: ['Zurych, dworzec główny', 47.3779, 8.5403, [['train', 'Pociąg SBB', 'Zürich HB', 12, 7]]],
  ZTH: ['Zakintos, miasto', 37.7870, 20.8990, [['taxi', 'Taksówka', null, 10, 15]]],
};

/** Poprawki położenia lotnisk z błędnymi współrzędnymi w źródłach danych. */
export const AIRPORT_FIX: Record<string, [number, number]> = {
  BEM: [32.4019, -6.3159],
};

export interface TransferOption {
  mode: TransferMode;
  name: string;
  /** Dokąd dowozi (przystanek docelowy). */
  to: string;
  lat: number;
  lon: number;
  minutes: number;
  /** Cena w walucie lokalnej (null = nie znamy). */
  price: number | null;
  currency: string;
  /** Cena w złotych (gdy znamy kurs). */
  pln: number | null;
  /** true = szacunek (taksówka bez stałej stawki). */
  estimated: boolean;
}

export interface AirportTransfer {
  code: string;
  center: { name: string; lat: number; lon: number };
  options: TransferOption[];
}

const km = (aLat: number, aLon: number, bLat: number, bLon: number) => {
  const r = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
export const kmBetween = km;

/** Kurs: ile złotych za 1 jednostkę waluty kraju (z meta.fx: rate za `unit` jednostek). */
export type FxLookup = Record<string, { currency: string; rate: number; unit: number }>;

/**
 * Dojazdy z lotniska do miasta: dane z tabeli, a gdy brak taksówki — szacunek jej ceny
 * (15 zł + 4 zł/km drogi, przemnożone przez poziom cen w kraju; droga ≈ 1,3 × odległość w linii prostej).
 */
export function transferOptions(
  code: string,
  airport: { lat: number | null; lon: number | null; countryCode: string },
  fx?: FxLookup,
): AirportTransfer | null {
  const t = T[code];
  if (!t) return null;
  const [name, cLat, cLon, opts] = t;
  const [aLat, aLon] = AIRPORT_FIX[code] ?? [airport.lat, airport.lon];
  const currency = COUNTRY_CURRENCY[airport.countryCode] ?? 'EUR';
  const f = fx?.[airport.countryCode];
  const toPln = (p: number | null) => (p == null ? null : currency === 'PLN' ? p : f && f.currency === currency ? (p * f.rate) / f.unit : null);
  const options: TransferOption[] = opts.map(([mode, line, to, minutes, price, lat, lon]) => ({
    mode,
    name: line,
    to: to ?? name,
    lat: lat ?? cLat,
    lon: lon ?? cLon,
    minutes,
    price,
    currency,
    pln: toPln(price),
    estimated: false,
  }));
  if (!options.some((o) => o.mode === 'taxi') && aLat != null && aLon != null) {
    const road = km(aLat, aLon, cLat, cLon) * 1.3;
    const level = PRICE_LEVEL[airport.countryCode]?.[0] ?? 1;
    const pln = Math.round(((15 + 4 * road) * level) / 5) * 5;
    const local = f && f.currency === currency ? Math.round(((pln * f.unit) / f.rate) / 5) * 5 : currency === 'PLN' ? pln : null;
    options.push({
      mode: 'taxi',
      name: 'Taksówka',
      to: name,
      lat: cLat,
      lon: cLon,
      minutes: Math.round((10 + (road / 45) * 60) / 5) * 5,
      price: local,
      currency,
      pln,
      estimated: true,
    });
  }
  return { code, center: { name, lat: cLat, lon: cLon }, options };
}

/** Najtańszy dojazd komunikacją publiczną (bez taksówki) w złotych na osobę w jedną stronę. */
export function cheapestTransit(t: AirportTransfer | null): TransferOption | null {
  if (!t) return null;
  const pub = t.options.filter((o) => o.mode !== 'taxi' && o.pln != null);
  if (pub.length) return pub.reduce((a, b) => (b.pln! < a.pln! ? b : a));
  // tylko taksówka: koszt na osobę przy 2 osobach w aucie liczy wywołujący — tu zwracamy samą taksówkę
  return t.options.find((o) => o.mode === 'taxi' && o.pln != null) ?? null;
}

export const hasTransfers = (code: string) => code in T;
export const transferCodes = () => Object.keys(T);
