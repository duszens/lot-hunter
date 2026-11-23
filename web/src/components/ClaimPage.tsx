/**
 * Kalkulator odszkodowania za lot (?odszkodowanie, ?odszkodowanie=KTW-AGP): rozporządzenie 261/2004 / UK261,
 * wyjaśnienie krok po kroku i gotowy wniosek do przewoźnika (PL/EN) do skopiowania.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Scale } from 'lucide-react';
import { fetchMeta, type GeoAirport, type Meta } from '../lib/api';
import { EU_CARRIERS, claimLetter, compensation, flightKm, type Cause, type Notice, type Problem } from '../../../shared/eu261';
import { Choice, Panel, ToolPage, input } from './ToolUi';

const sym = (c: string) => (c === 'GBP' ? '£' : '€');

export default function ClaimPage() {
  const init = (new URLSearchParams(location.search).get('odszkodowanie') ?? '').toUpperCase().split('-');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [from, setFrom] = useState(init[0] || 'KTW');
  const [to, setTo] = useState(init[1] || '');
  const [carrier, setCarrier] = useState('Ryanair');
  const [problem, setProblem] = useState<Problem>('delay');
  const [delayH, setDelayH] = useState(3);
  const [delayM, setDelayM] = useState(30);
  const [noFlight, setNoFlight] = useState(false);
  const [cause, setCause] = useState<Cause>('unknown');
  const [notice, setNotice] = useState<Notice>('<7');
  const [earlier, setEarlier] = useState(0);
  const [people, setPeople] = useState(1);
  const [lang, setLang] = useState<'pl' | 'en'>('en');
  const [form, setForm] = useState({ name: '', booking: '', flight: '', date: '', iban: '' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchMeta().then(setMeta, () => {});
  }, []);

  const airports = useMemo(() => {
    if (!meta) return [] as GeoAirport[];
    const all = new Map<string, GeoAirport>();
    for (const a of [...meta.origins, ...meta.destinations, ...(meta.viaDestinations ?? [])]) if (a.lat != null) all.set(a.code, a);
    return [...all.values()].sort((a, b) => a.city.localeCompare(b.city, 'pl'));
  }, [meta]);
  const A = airports.find((a) => a.code === from) ?? null;
  const B = airports.find((a) => a.code === to) ?? null;
  const km = A && B ? flightKm(A, B) : null;
  const delayMin = noFlight ? Infinity : delayH * 60 + delayM;

  const res = useMemo(
    () =>
      A && B && km != null
        ? compensation({
            problem,
            km,
            from: A.countryCode,
            to: B.countryCode,
            euCarrier: EU_CARRIERS.includes(carrier),
            arrivalDelayMin: problem === 'delay' ? delayH * 60 + delayM : delayMin,
            cause,
            notice,
            rerouteEarlierMin: earlier,
          })
        : null,
    [A, B, km, problem, carrier, delayH, delayM, delayMin, cause, notice, earlier],
  );
  const eurRate = meta?.fx?.de?.currency === 'EUR' ? meta.fx.de.rate : null;
  const gbpRate = meta?.fx?.gb?.currency === 'GBP' ? meta.fx.gb.rate : null;
  const rate = res?.currency === 'GBP' ? gbpRate : eurRate;

  const letter =
    res && res.amount > 0
      ? claimLetter(lang, {
          ...form,
          route: A && B ? `${A.city} (${A.code}) – ${B.city} (${B.code})` : '',
          problem,
          delayMin: delayH * 60 + delayM,
          amount: res.amount,
          currency: res.currency,
        })
      : '';

  const copy = async () => {
    await navigator.clipboard.writeText(letter);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const sel = `${input} w-full`;
  return (
    <ToolPage
      title="Odszkodowanie za opóźniony lub odwołany lot"
      docTitle="Odszkodowanie za opóźniony lot — kalkulator EU261"
      Icon={Scale}
      lead="Przy opóźnieniu od 3 godzin, odwołaniu lotu albo nadkomplecie przewoźnik płaci 250, 400 albo 600 € na osobę — także Ryanair i Wizz Air. Sprawdź, ile się należy, i skopiuj gotowy wniosek."
    >
      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Panel className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[14px] font-semibold text-ink">
              Skąd
              <select className={`${sel} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)}>
                {airports.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.city} ({a.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[14px] font-semibold text-ink">
              Dokąd (cel podróży — przy przesiadce na jednej rezerwacji ostatnie lotnisko)
              <select className={`${sel} mt-1`} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">— wybierz —</option>
                {airports.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.city} ({a.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[14px] font-semibold text-ink">
              Przewoźnik
              <select className={`${sel} mt-1`} value={carrier} onChange={(e) => setCarrier(e.target.value)}>
                {EU_CARRIERS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
                <option value="other">inny, spoza UE (np. Pegasus, Turkish, Wizz Air UK, Jet2)</option>
              </select>
            </label>
            <label className="text-[14px] font-semibold text-ink">
              Liczba pasażerów
              <input type="number" min={1} max={9} value={people} onChange={(e) => setPeople(Math.max(1, Math.min(9, Number(e.target.value) || 1)))} className={`${sel} mt-1`} />
            </label>
          </div>
          <Choice<Problem>
            q="Co się stało?"
            value={problem}
            onChange={setProblem}
            options={[
              ['delay', 'opóźnienie'],
              ['cancel', 'odwołanie lotu'],
              ['denied', 'nie wpuszczono mnie (nadkomplet)'],
            ]}
          />
          {problem === 'cancel' && (
            <Choice<Notice>
              q="Kiedy przewoźnik powiadomił o odwołaniu?"
              value={notice}
              onChange={setNotice}
              options={[
                ['<7', 'krócej niż 7 dni przed wylotem'],
                ['7-13', '7–13 dni przed'],
                ['14+', '14 dni lub wcześniej'],
              ]}
            />
          )}
          <fieldset>
            <legend className="mb-1.5 text-[14px] font-semibold text-ink">
              {problem === 'delay' ? 'O ile później wylądowałeś w celu? (liczy się otwarcie drzwi)' : 'O ile później dotarłeś do celu lotem zastępczym?'}
            </legend>
            <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink-2">
              <input type="number" min={0} max={72} value={delayH} disabled={noFlight && problem !== 'delay'} onChange={(e) => setDelayH(Math.max(0, Number(e.target.value) || 0))} className={`${input} w-20`} aria-label="godziny" />
              h
              <input type="number" min={0} max={59} step={5} value={delayM} disabled={noFlight && problem !== 'delay'} onChange={(e) => setDelayM(Math.max(0, Math.min(59, Number(e.target.value) || 0)))} className={`${input} w-20`} aria-label="minuty" />
              min
              {problem !== 'delay' && (
                <label className="ml-2 inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={noFlight} onChange={(e) => setNoFlight(e.target.checked)} /> nie poleciałem (zwrot pieniędzy)
                </label>
              )}
            </div>
            {problem === 'cancel' && !noFlight && (
              <label className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
                Lot zastępczy wyleciał wcześniej niż planowo o
                <input type="number" min={0} max={1440} step={15} value={earlier} onChange={(e) => setEarlier(Math.max(0, Number(e.target.value) || 0))} className={`${input} w-24`} />
                min
              </label>
            )}
          </fieldset>
          {problem !== 'denied' && (
            <Choice<Cause>
              q="Przyczyna podana przez przewoźnika"
              value={cause}
              onChange={setCause}
              options={[
                ['unknown', 'nie wiem / brak'],
                ['airline', 'usterka, brak załogi, strajk pracowników linii, opóźniony poprzedni lot'],
                ['extraordinary', 'pogoda, strajk kontrolerów, zamknięte lotnisko'],
              ]}
            />
          )}
        </Panel>

        <div className="space-y-4">
          <Panel className={res && res.amount > 0 ? 'border-green/50' : ''}>
            {!res && <p className="text-ink-2">Wybierz lotnisko docelowe.</p>}
            {res && (
              <>
                <p className="text-[14px] font-semibold uppercase tracking-wide text-muted">Należy się</p>
                <p className={`text-[44px] font-extrabold leading-none tabular-nums ${res.amount > 0 ? 'text-green' : 'text-ink-2'}`}>
                  {res.amount * people} {sym(res.currency)}
                </p>
                {res.amount > 0 && (
                  <p className="mt-1 text-[14px] text-ink-2">
                    {people > 1 && `${res.amount} ${sym(res.currency)} na osobę · `}
                    {rate && `ok. ${Math.round(res.amount * people * rate).toLocaleString('pl-PL')} zł`}
                    {res.halved && ' · obniżone o 50%'}
                  </p>
                )}
                <ul className="mt-3 space-y-1.5 text-[14px] text-ink-2">
                  {res.reasons.map((r) => (
                    <li key={r} className="flex gap-1.5">
                      <span className="text-cyan" aria-hidden="true">›</span>
                      {r}
                    </li>
                  ))}
                </ul>
                {res.care.length > 0 && (
                  <>
                    <p className="mt-3 text-[14px] font-semibold text-ink">Niezależnie od odszkodowania</p>
                    <ul className="mt-1 space-y-1 text-[14px] text-ink-2">
                      {res.care.map((r) => (
                        <li key={r}>• {r}</li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </Panel>
          {km != null && A && B && (
            <p className="text-[13px] text-muted">
              {A.city} – {B.city}: {km.toLocaleString('pl-PL')} km po ortodromie (tak liczą sądy i przewoźnicy).
            </p>
          )}
        </div>
      </div>

      {letter && (
        <Panel className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold text-ink">Wniosek do przewoźnika</h2>
            <Choice<'pl' | 'en'> q="" value={lang} onChange={setLang} options={[['en', 'po angielsku (zalecane)'], ['pl', 'po polsku']]} />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                ['name', 'Imię i nazwisko'],
                ['booking', 'Numer rezerwacji'],
                ['flight', 'Numer lotu, np. FR1234'],
                ['date', 'Data lotu'],
                ['iban', 'IBAN do wypłaty'],
              ] as const
            ).map(([k, label]) => (
              <input key={k} placeholder={label} aria-label={label} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className={input} />
            ))}
          </div>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-bg p-3 text-[13px] leading-relaxed text-ink-2">{letter}</pre>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cyan px-3 text-[15px] font-bold text-bg">
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? 'Skopiowano' : 'Kopiuj treść'}
            </button>
            <span className="text-[13px] text-muted">Dane, które wpisujesz, zostają w Twojej przeglądarce — nigdzie ich nie wysyłamy.</span>
          </div>
        </Panel>
      )}

      <Panel className="mt-4">
        <h2 className="text-[18px] font-bold text-ink">Jak odzyskać pieniądze — krok po kroku</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px] text-ink-2">
          <li>Na lotnisku zrób zdjęcie tablicy odlotów, zapisz godzinę lądowania i zachowaj kartę pokładową oraz paragony.</li>
          <li>
            Złóż wniosek u przewoźnika — przez formularz na jego stronie (Pomoc → Reklamacje / EU261) albo e-mailem. Ryanair i Wizz Air mają osobne formularze
            dla odszkodowań; treść powyżej możesz w nich wkleić.
          </li>
          <li>Przewoźnik ma zwykle 30–60 dni na odpowiedź. Nie zgadzaj się na voucher, jeśli wolisz pieniądze — masz do nich prawo.</li>
          <li>
            Po odmowie albo braku odpowiedzi złóż bezpłatną skargę do Urzędu Lotnictwa Cywilnego (lot z Polski) albo do urzędu lotnictwa w kraju, z którego
            leciałeś. Możesz też pozwać przewoźnika w polskim sądzie właściwym dla lotniska wylotu albo przylotu (postępowanie uproszczone, opłata od 100 zł).
          </li>
          <li>Nie zwlekaj: w polskich sądach przyjmuje się zwykle roczny termin na dochodzenie roszczenia od dnia lotu.</li>
        </ol>
        <p className="mt-3 text-[13px] text-muted">
          Kalkulator orientacyjny, na podstawie rozporządzenia (WE) nr 261/2004 i wyroków TSUE (Sturgeon, Nelson, Folkerts, Krüsemann). Firmy odzyskujące
          odszkodowania biorą zwykle 25–35% kwoty — sam wniosek jest bezpłatny. To nie jest porada prawna.
        </p>
      </Panel>
    </ToolPage>
  );
}
