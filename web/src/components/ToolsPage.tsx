/**
 * Spis narzędzi (?narzedzia): odszkodowanie, bagaż, pakowanie, pociąg czy samolot, mapa podróżnika, rekordy cen
 * i wcześniejsze podstrony (quiz, planer urlopu, widżet).
 */
import { BaggageClaim, CalendarRange, Compass, Map as MapIcon, Scale, Shirt, TrainFront, Trophy, Wrench, Code2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ToolPage } from './ToolUi';

const TOOLS: { href: string; Icon: LucideIcon; title: string; text: string }[] = [
  { href: '?odszkodowanie', Icon: Scale, title: 'Odszkodowanie za lot', text: 'Opóźnienie, odwołanie, nadkomplet: ile się należy (250–600 €) i gotowy wniosek do przewoźnika.' },
  { href: '?bagaz', Icon: BaggageClaim, title: 'Czy mój bagaż się zmieści?', text: 'Wpisz wymiary torby — zobaczysz, u których linii poleci za darmo pod fotelem, a gdzie trzeba dopłacić.' },
  { href: '?pakowanie', Icon: Shirt, title: 'Co spakować?', text: 'Lista dopasowana do pogody w miejscu i miesiącu, długości wyjazdu i bagażu — z odhaczaniem.' },
  { href: '?pociag', Icon: TrainFront, title: 'Lecieć czy jechać?', text: 'Wiedeń, Praga, Budapeszt, Gdańsk, Berlin: samolot i pociąg od centrum do centrum — czas, koszt, CO₂.' },
  { href: '?mapa', Icon: MapIcon, title: 'Mapa podróżnika', text: 'Zaznacz kraje, w których byłeś, i zobacz najtańsze loty tam, gdzie jeszcze nie byłeś.' },
  { href: '?rekordy', Icon: Trophy, title: 'Rekordy cen', text: 'Trasy najtańsze od początku naszych pomiarów, największe spadki w tydzień i ceny „do pobicia”.' },
  { href: '?dokad', Icon: Compass, title: 'Dokąd polecieć?', text: 'Kilka pytań i kierunki dopasowane do Ciebie.' },
  { href: '?urlop', Icon: CalendarRange, title: 'Planer urlopu', text: 'Jak ułożyć dni urlopu przy świętach, żeby mieć najwięcej wolnego.' },
  { href: 'widzet.html', Icon: Code2, title: 'Widżet na stronę', text: 'Najlepsze okazje z Katowic i Krakowa na Twoim blogu lub forum.' },
];

export default function ToolsPage() {
  return (
    <ToolPage title="Narzędzia" docTitle="Narzędzia podróżnika" Icon={Wrench} lead="Przydatne przed wyjazdem i po nim — wszystko działa w przeglądarce, bez zakładania konta.">
      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map(({ href, Icon, title, text }) => (
          <li key={href}>
            <a href={href} className="group flex h-full flex-col rounded-xl border border-line bg-panel p-4 hover:border-cyan-dim">
              <span className="flex items-center gap-2 text-[17px] font-bold text-ink">
                <Icon size={19} className="text-cyan" aria-hidden="true" />
                <span className="group-hover:underline">{title}</span>
              </span>
              <span className="mt-1 text-[14px] text-ink-2">{text}</span>
            </a>
          </li>
        ))}
      </ul>
    </ToolPage>
  );
}
