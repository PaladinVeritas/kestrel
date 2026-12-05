'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { TIER_META } from '@/lib/sourcesMeta';
import { TIER_ORDER } from './RailSourcesPanel';
import { RailSection } from './RailSection';

interface RailDisplayPanelProps {
  onResetCardPositions: () => void;
}

const TIER_DESC: Record<(typeof TIER_ORDER)[number], string> = {
  primary: 'FOIA, courts, 990s, LEIs, LittleSis & RDAP/DNS.',
  community: 'Reddit, Hacker News, Stack Exchange & @handles.',
  archive: 'Wikidata, Internet Archive scans & rare books.',
  scholarship: 'ORCID researchers, papers & monographs.',
  open_web: 'Live web search, press & Wiby indie sites.',
};

const SHORTCUTS: Array<[string, string]> = [
  ['Focus search', '/'],
  ['Toggle Dossier & Brief', 'B / I'],
  ['Spotlight board cards', 'F'],
  ['Fit entire board', 'R'],
  ['Fly hops', '← / →'],
  ['Collapse rails / panels', 'Esc'],
];

export function RailDisplayPanel({
  onResetCardPositions,
}: RailDisplayPanelProps) {
  return (
    <div className="space-y-3">
      {/* Card positions (layout mode itself lives in the dock's View menu) */}
      <div
        title="Undo manual dragging. Change the layout from View in the bottom dock."
        className="flex items-center justify-between gap-2"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
          Card positions
        </span>
        <button
          type="button"
          onClick={onResetCardPositions}
          className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-50 hover:underline"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      <RailSection
        title="Provenance tiers"
        summary={
          <span className="flex items-center gap-1">
            {TIER_ORDER.map((tier) => (
              <span key={tier} className={`h-1.5 w-1.5 rounded-full ${TIER_META[tier].dotClass}`} />
            ))}
          </span>
        }
      >
        <div className="space-y-0.5">
          {TIER_ORDER.map((tier) => {
            const meta = TIER_META[tier];
            return (
              <div
                key={tier}
                title={TIER_DESC[tier]}
                className={`flex items-center gap-1.5 px-1 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClass}`} />
                <span className="shrink-0">{meta.label}</span>
                <span className="truncate font-normal text-ink-500">{TIER_DESC[tier]}</span>
              </div>
            );
          })}
        </div>
      </RailSection>

      <RailSection title="Shortcuts" summary={`${SHORTCUTS.length}`}>
        <div className="space-y-1 font-mono text-[11px] text-ink-400">
          {SHORTCUTS.map(([label, key]) => (
            <div key={label} className="flex justify-between">
              <span>{label}</span>
              <kbd className="rounded border border-ink-line bg-ink-950 px-1.5 text-ink-200">{key}</kbd>
            </div>
          ))}
        </div>
      </RailSection>
    </div>
  );
}
