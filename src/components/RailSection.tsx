'use client';

import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';

interface RailSectionProps {
  title: React.ReactNode;
  /** Shown beside the title so the collapsed section still says what's inside. */
  summary?: React.ReactNode;
  /** Controls that sit in the header without toggling it (e.g. Test now, Clear). */
  actions?: React.ReactNode;
  defaultOpen?: boolean;
  /** Nested group inside a section: lighter header, no top divider. */
  nested?: boolean;
  children: React.ReactNode;
}

export function RailSection({
  title,
  summary,
  actions,
  defaultOpen = false,
  nested = false,
  children,
}: RailSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={nested ? '' : 'border-t border-ink-line pt-3 first:border-t-0 first:pt-0'}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
            nested
              ? 'rounded-lg px-1 py-1 text-[11px] font-semibold hover:bg-ink-950'
              : 'py-0.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400 hover:text-ink-200'
          }`}
        >
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-ink-500 transition-transform ${open ? 'rotate-90' : ''}`}
          />
          <span className="flex min-w-0 items-center gap-1.5 truncate">{title}</span>
          {summary !== undefined && summary !== null && summary !== '' && (
            <span className="ml-auto shrink-0 truncate font-mono text-[10px] font-normal normal-case tracking-normal text-ink-500">
              {summary}
            </span>
          )}
        </button>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
      {open && <div className={nested ? 'mt-1 pl-1' : 'mt-2'}>{children}</div>}
    </section>
  );
}
