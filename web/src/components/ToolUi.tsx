/**
 * Wspólne elementy podstron-narzędzi (odszkodowanie, bagaż, pakowanie, pociąg, mapa podróżnika, rekordy).
 */
import { useEffect, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { SiteHeader } from './SiteHeader';

export const chip = (on: boolean) =>
  `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[15px] font-semibold ${
    on ? 'border-cyan-dim bg-cyan/10 text-ink' : 'border-line bg-panel-2 text-ink-2 hover:border-line-2'
  }`;

export const input = 'h-9 rounded-lg border border-line bg-panel-2 px-2.5 text-[15px] text-ink placeholder:text-muted focus:border-cyan-dim focus:outline-none';

export function Choice<T extends string | number>({ q, value, options, onChange }: { q: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-semibold text-ink">{q}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, label]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={chip(value === v)}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ToolPage({ title, docTitle, Icon, lead, children, wide = false }: { title: string; docTitle: string; Icon: LucideIcon; lead: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    document.title = `${docTitle} — Lot Hunter`;
  }, [docTitle]);
  return (
    <div className="min-h-dvh">
      <SiteHeader current="tools" />
      <main className={`mx-auto ${wide ? 'max-w-6xl' : 'max-w-5xl'} px-4 pb-14 pt-6 sm:px-6`}>
        <p className="text-[14px] text-muted">
          <a href="?narzedzia" className="hover:text-ink">
            Narzędzia
          </a>{' '}
          › {title}
        </p>
        <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold leading-tight tracking-tight text-ink">
          <Icon size={26} className="text-cyan" aria-hidden="true" />
          {title}
        </h1>
        <div className="mt-1 max-w-3xl text-[15px] text-ink-2">{lead}</div>
        {children}
      </main>
    </div>
  );
}

export const Panel = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`rounded-xl border border-line bg-panel p-4 ${className}`}>{children}</section>
);

/** Nazwa kraju po polsku z kodu (Intl), np. „es” → „Hiszpania”. */
const regions = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['pl'], { type: 'region' }) : null;
export const countryName = (cc: string) => {
  try {
    return regions?.of(cc.toUpperCase()) ?? cc.toUpperCase();
  } catch {
    return cc.toUpperCase();
  }
};
