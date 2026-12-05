'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { Link2, Maximize2, Search, StickyNote, X } from 'lucide-react';
import type { SourceTier } from '@/types/search';
import type { DockMenu } from './BoardDock';

const TIER_FILTERS = [
  { id: 'all', label: 'All Tiers' },
  { id: 'primary', label: 'Primary' },
  { id: 'community', label: 'Community' },
  { id: 'archive', label: 'Archive' },
  { id: 'scholarship', label: 'Scholarly' },
  { id: 'open_web', label: 'Video / Web' },
] as const;

export interface BoardToolPaletteProps {
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  setTierFilter: Dispatch<SetStateAction<SourceTier | 'all'>>;
  tierFilter: SourceTier | 'all';
  spotlightOpen: boolean;
  spotlightInputRef: RefObject<HTMLInputElement | null>;
  spotlightQuery: string;
  setSpotlightQuery: Dispatch<SetStateAction<string>>;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  setSpotlightOpen: Dispatch<SetStateAction<boolean>>;
  addAnalystNoteAt: (bx?: number | undefined, by?: number | undefined) => void;
  setLinkMode: Dispatch<SetStateAction<boolean>>;
  setLinkSourceId: Dispatch<SetStateAction<string | null>>;
  linkMode: boolean;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const TOOL_BASE =
  'flex h-9 w-9 items-center justify-center rounded-xl transition';
const TOOL_IDLE = 'text-ink-300 hover:bg-ink-950 hover:text-ink-100';
const TOOL_ACTIVE = 'bg-accent/15 text-accent';

export function BoardToolPalette({
  setDockMenu,
  setTourActive,
  setTierFilter,
  tierFilter,
  spotlightOpen,
  spotlightInputRef,
  spotlightQuery,
  setSpotlightQuery,
  hasSpotlight,
  spotlightMatchIds,
  setSpotlightOpen,
  addAnalystNoteAt,
  setLinkMode,
  setLinkSourceId,
  linkMode,
  fitBounds,
  liveBounds,
}: BoardToolPaletteProps) {
  const filterActive = hasSpotlight || tierFilter !== 'all';

  return (
    <div className="pointer-events-none fixed left-[64px] top-1/2 z-20 hidden -translate-y-1/2 items-start gap-2 md:flex">
      <div
        role="toolbar"
        aria-label="Board tools"
        aria-orientation="vertical"
        className="pointer-events-auto flex flex-col items-center gap-1 rounded-2xl border border-ink-line bg-ink-900 p-1.5 shadow-2xl"
      >
        <button
          type="button"
          onClick={() => {
            if (spotlightOpen) {
              setSpotlightOpen(false);
              return;
            }
            setDockMenu(null);
            setSpotlightOpen(true);
            setTimeout(() => spotlightInputRef.current?.focus(), 20);
          }}
          title="Filter cards by text or source tier (F)"
          aria-pressed={spotlightOpen}
          className={`${TOOL_BASE} ${
            spotlightOpen || filterActive ? TOOL_ACTIVE : TOOL_IDLE
          }`}
        >
          <Search className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => addAnalystNoteAt()}
          title="Drop Analyst Note card (or double-click canvas)"
          className={`${TOOL_BASE} ${TOOL_IDLE}`}
        >
          <StickyNote className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setLinkMode((v) => !v);
            setLinkSourceId(null);
          }}
          title="Draw custom connector link between two cards"
          aria-pressed={linkMode}
          className={`${TOOL_BASE} ${linkMode ? TOOL_ACTIVE : TOOL_IDLE}`}
        >
          <Link2 className="h-4 w-4" />
        </button>

        <span className="my-0.5 h-px w-5 bg-ink-line" />

        <button
          type="button"
          onClick={() => {
            setTourActive(false);
            fitBounds(liveBounds, true);
          }}
          title="Fit entire board in view (R)"
          className={`${TOOL_BASE} ${TOOL_IDLE}`}
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Spotlight flyout */}
      {spotlightOpen && (
        <div className="pointer-events-auto w-[260px] space-y-2 rounded-2xl border border-ink-line bg-ink-900 p-2.5 text-ink-100 shadow-2xl">
          <div className="flex items-center gap-1.5 rounded-xl border border-ink-50/60 bg-ink-950 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-ink-50" />
            <input
              ref={spotlightInputRef}
              type="text"
              value={spotlightQuery}
              onChange={(e) => setSpotlightQuery(e.target.value)}
              placeholder="Filter cards..."
              className="min-w-0 flex-1 bg-transparent text-xs text-ink-100 placeholder:text-ink-500 focus:outline-none"
            />
            {hasSpotlight && (
              <span className="font-mono text-[10px] text-ink-50">
                {spotlightMatchIds.size}
              </span>
            )}
            <button
              type="button"
              title="Clear filter"
              onClick={() => {
                setSpotlightQuery('');
                setTierFilter('all');
                setSpotlightOpen(false);
              }}
              className="rounded-full p-0.5 text-ink-400 hover:text-ink-200"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {TIER_FILTERS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTierFilter(t.id)}
                className={`rounded-md border px-2 py-1 text-[11px] transition ${
                  tierFilter === t.id
                    ? 'border-ink-50/60 bg-ink-50/20 font-medium text-ink-50'
                    : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
