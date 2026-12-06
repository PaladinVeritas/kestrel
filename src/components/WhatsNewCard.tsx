'use client';

import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

const STORAGE_KEY = 'darksearch_whats_new_v1';
// Bump when the list below changes so returning users see it once more.
const RELEASE_ID = 'orbit-pods-2026-12';

const ITEMS: { title: string; body: string }[] = [
  {
    title: 'Tier-Grouped Radial Pods',
    body: 'Sources orbit each Inquiry Hub in up to five sculpted tier pods, with quiet sources tucked neatly into pod footers.',
  },
  {
    title: 'Inline Source Quick-Peek',
    body: 'Click any source pill on a pod to preview its top ranked leads and place them straight onto the board.',
  },
  {
    title: 'Fixated Branches & Clean Proposed Links',
    body: 'Placed leads snap into structured outward lanes, and "N links" opens an aligned ghost column with card-docked + Link badges.',
  },
  {
    title: 'Sleek Docked Side Panel',
    body: 'Full-height dark Dossier drawer with segmented pill tabs, glowing filter badges, and hover-revealed analyst tools.',
  },
];

export function WhatsNewCard() {
  // Read after mount: localStorage is not available during prerender.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(localStorage.getItem(STORAGE_KEY) !== RELEASE_ID);
    } catch {
      // Storage blocked: skip the card rather than show it every visit.
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, RELEASE_ID);
    } catch {
      // Ignore quota / private-browsing storage errors
    }
  };

  return (
    <section
      aria-label="What's new"
      // Mobile: full width just above the tab bar. Desktop: corner card past the rail.
      className="animate-fade-up fixed inset-x-3 bottom-[76px] z-30 max-h-[calc(100dvh-180px)] overflow-y-auto rounded-xl border border-ink-line bg-ink-900 p-3.5 text-ink-50 shadow-xl md:inset-x-auto md:bottom-4 md:left-[128px] md:z-30 md:w-[300px]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <Sparkles className="h-3.5 w-3.5 text-accent" />
          What&apos;s new
        </h2>
        <button
          type="button"
          onClick={dismiss}
          title="Dismiss"
          className="rounded p-0.5 text-ink-500 hover:bg-ink-800 hover:text-ink-50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <ul className="mt-2.5 space-y-2">
        {ITEMS.map((item) => (
          <li key={item.title} className="text-xs leading-relaxed">
            <span className="font-semibold text-ink-100">{item.title}.</span>{' '}
            <span className="text-ink-400">{item.body}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={dismiss}
        className="mt-3 w-full rounded-lg border border-ink-line bg-ink-950 px-3 py-1.5 text-xs font-medium text-ink-200 hover:border-ink-600 hover:text-ink-50"
      >
        Got it
      </button>
    </section>
  );
}
