/**
 * Nagłówek podstron: logo i nawigacja między częściami serwisu. Na telefonie same ikony z podpisem dla czytników.
 */
import { CalendarRange, Landmark, PlaneLanding, Route, TicketsPlane, Waypoints, Wrench } from 'lucide-react';

export type Section = 'deals' | 'planner' | 'leave' | 'trips' | 'sights' | 'airports' | 'quiz' | 'tools';

export const NAV: { id: Section; href: string; label: string; Icon: typeof Route }[] = [
  { id: 'deals', href: import.meta.env.BASE_URL, label: 'Okazje', Icon: TicketsPlane },
  { id: 'planner', href: '?planer', label: 'Planer podróży', Icon: Route },
  { id: 'leave', href: '?urlop', label: 'Planer urlopu', Icon: CalendarRange },
  { id: 'trips', href: '?wycieczki', label: 'Wycieczki', Icon: Waypoints },
  { id: 'sights', href: '?zobacz', label: 'Co zobaczyć', Icon: Landmark },
  { id: 'airports', href: '?lotniska', label: 'Z lotniska do miasta', Icon: PlaneLanding },
  { id: 'tools', href: '?narzedzia', label: 'Narzędzia', Icon: Wrench },
];

export function NavLinks({ current, compact = false }: { current: Section; compact?: boolean }) {
  return (
    <nav className="flex items-center gap-0.5 text-[15px]" aria-label="Części serwisu">
      {NAV.map(({ id, href, label, Icon }) => (
        <a
          key={id}
          href={href}
          aria-current={id === current ? 'page' : undefined}
          title={label}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold ${
            id === current ? 'bg-panel-2 text-ink' : 'text-ink-2 hover:text-ink'
          }`}
        >
          <Icon size={16} aria-hidden="true" className={id === current ? 'text-cyan' : ''} />
          <span className={compact ? 'sr-only xl:not-sr-only' : 'sr-only md:not-sr-only'}>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function SiteHeader({ current, children }: { current: Section; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-[1100] border-b border-line bg-bg/90 backdrop-blur print:hidden">
      <div className="flex h-14 items-center gap-3 px-4 sm:gap-4 sm:px-5">
        <a href={import.meta.env.BASE_URL} className="flex shrink-0 items-center gap-2.5 text-ink" aria-label="Lot Hunter, strona główna">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
          <span className="hidden text-[19px] font-extrabold tracking-tight lg:inline">Lot Hunter</span>
        </a>
        <NavLinks current={current} />
        {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}
