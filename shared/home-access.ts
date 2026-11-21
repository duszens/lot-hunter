/**
 * Dojazd na nasze lotniska (KTW, KRK) i parkingi — orientacyjnie, stan XI 2026. Ceny i rozkłady sprawdź
 * u przewoźnika; parkingi mają promocje i taryfy sezonowe.
 */
export interface AccessOption {
  mode: 'train' | 'bus' | 'taxi';
  name: string;
  from: string;
  minutes: number;
  /** Cena biletu w jedną stronę (zł) albo kursu taksówką. */
  price: string;
  note?: string;
}

export interface HomeAccess {
  options: AccessOption[];
  parking: { text: string; perDay: number };
}

export const HOME_ACCESS: Record<string, HomeAccess> = {
  KTW: {
    options: [
      { mode: 'train', name: 'Koleje Śląskie, taryfa „Taniej do Pyrzowic”', from: 'Katowice, Gliwice, Bytom, Tarnowskie Góry', minutes: 55, price: '13 zł', note: 'stacja Pyrzowice Lotnisko ok. 500 m od terminali; z Częstochowy i Zawiercia linia S9' },
      { mode: 'bus', name: 'Autobus AP (ZTM)', from: 'Katowice, dworzec', minutes: 50, price: 'bilet ZTM ok. 8 zł', note: 'w nocy przerwa w kursowaniu' },
      { mode: 'bus', name: 'Metrolinie M11, M14, M19, M116 (ZTM)', from: 'Sosnowiec, Gliwice, Tarnowskie Góry, Bytom', minutes: 60, price: 'bilet ZTM' },
      { mode: 'taxi', name: 'Taksówka', from: 'Katowice, centrum', minutes: 35, price: 'ok. 150–200 zł' },
    ],
    parking: { text: 'oficjalny P4/P5 w promocji: 6–8 dni 84 zł, 13–15 dni 123 zł; prywatne od ok. 130 zł/tydzień', perDay: 15 },
  },
  KRK: {
    options: [
      { mode: 'train', name: 'Pociąg Kraków Główny → Kraków Lotnisko', from: 'Kraków, dworzec główny', minutes: 20, price: 'ok. 12 zł', note: 'co ok. 30 min, stacja przy terminalu' },
      { mode: 'bus', name: 'Autobus 208 (w nocy 902)', from: 'Kraków, Dworzec Główny', minutes: 40, price: 'bilet aglomeracyjny ok. 6 zł' },
      { mode: 'taxi', name: 'Taksówka', from: 'Kraków, centrum', minutes: 25, price: 'ok. 90–120 zł' },
    ],
    parking: { text: 'P2/P3 ok. 130 zł za 4 dni, 160 zł za tydzień; prywatne od ok. 65–130 zł/tydzień', perDay: 25 },
  },
};

/** Stawka dobowa parkingu przy lotnisku (zł) — dla lotnisk bez danych szacunek. */
export const parkingPerDay = (code: string) => HOME_ACCESS[code]?.parking.perDay ?? 20;
