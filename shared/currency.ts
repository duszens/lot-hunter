/** Waluta w kraju docelowym (kod kraju ISO, małe litery). Kraje bez wpisu: nie pokazujemy kursu. */
export const COUNTRY_CURRENCY: Record<string, string> = {
  // strefa euro (Bułgaria od 2026)
  at: 'EUR', be: 'EUR', bg: 'EUR', cy: 'EUR', de: 'EUR', ee: 'EUR', es: 'EUR', fi: 'EUR', fr: 'EUR', gr: 'EUR',
  hr: 'EUR', ie: 'EUR', it: 'EUR', lt: 'EUR', lu: 'EUR', lv: 'EUR', me: 'EUR', mt: 'EUR', nl: 'EUR', pt: 'EUR',
  si: 'EUR', sk: 'EUR', xk: 'EUR',
  // pozostała Europa i okolice
  al: 'ALL', ba: 'BAM', ch: 'CHF', cz: 'CZK', dk: 'DKK', gb: 'GBP', ge: 'GEL', hu: 'HUF', is: 'ISK', md: 'MDL',
  mk: 'MKD', no: 'NOK', ro: 'RON', rs: 'RSD', se: 'SEK', tr: 'TRY', ua: 'UAH', am: 'AMD', az: 'AZN',
  // Bliski Wschód i Afryka Północna
  ae: 'AED', eg: 'EGP', il: 'ILS', jo: 'JOD', ma: 'MAD', tn: 'TND', sa: 'SAR', qa: 'QAR', om: 'OMR', bh: 'BHD',
  kw: 'KWD', lb: 'LBP',
  // dalsze kierunki (bilety z przesiadką)
  kr: 'KRW', uz: 'UZS', kz: 'KZT', th: 'THB', jp: 'JPY', in: 'INR', us: 'USD', ca: 'CAD', cn: 'CNY',
};
