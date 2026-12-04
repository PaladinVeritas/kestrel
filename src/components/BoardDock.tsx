'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Clock, Focus, GitBranch, LayoutGrid, Link2, Map as MapIcon, Maximize2, Minus, Moon, MoreHorizontal, Pause, Play, Plus, RotateCcw, Search, SlidersHorizontal, Sparkles, StickyNote, Sun, Trash2, X, Zap } from 'lucide-react';
import { AppSettings, BoardDensityMode, BoardLayoutMode, BoardNode, BoardSurfaceTheme, SourceTier, SweepSpeedMode, TrailStep } from '@/types/search';
import Link from 'next/link';
import type { ViewportState } from '@/lib/board/viewport';
import type { ModalTab } from './KeysSupportModal';
import type { RailCategory } from './ControlRail';

export type DockMenu = 'hops' | 'layout' | 'more' | null;

export interface BoardDockProps {
  dockRef: RefObject<HTMLDivElement | null>;
  dockMenu: DockMenu;
  isPaper: boolean;
  trail: TrailStep[];
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  tourActive: boolean;
  activeStep: TrailStep | null;
  goToHop: (idx: number) => void;
  handlePruneBranch: (stepId: string) => void;
  layoutMode: BoardLayoutMode;
  handleChangeLayoutMode: (m: BoardLayoutMode) => void;
  setSurfaceTheme: Dispatch<SetStateAction<BoardSurfaceTheme>>;
  surfaceTheme: BoardSurfaceTheme;
  setTierFilter: Dispatch<SetStateAction<SourceTier | "all">>;
  tierFilter: SourceTier | "all";
  handleResetCardPositions: () => void;
  setMinimapOverride: Dispatch<SetStateAction<boolean | null>>;
  showMinimap: boolean;
  settings: AppSettings;
  saveSettings: (next: AppSettings) => void;
  openKeysOrSupport: (tab?: ModalTab) => void;
  openRail: (category: RailCategory, pin?: boolean) => void;
  aiReady: boolean;
  handleReturnHome: () => void;
  activeStepIndex: number;
  isolatedBranchId: string | null;
  selectedNode: BoardNode | null;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  handleChangeDensity: (nextDensity: BoardDensityMode) => void;
  expandedSources: Set<string>;
  boardDensity: BoardDensityMode;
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
  viewportRef: RefObject<ViewportState>;
  zoomBy: (delta: number, durationMs: number) => void;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number; }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number; };
  zoomLabelRef: RefObject<HTMLSpanElement | null>;
}

export function BoardDock({
  dockRef,
  dockMenu,
  isPaper,
  trail,
  setDockMenu,
  setTourActive,
  tourActive,
  activeStep,
  goToHop,
  handlePruneBranch,
  layoutMode,
  handleChangeLayoutMode,
  setSurfaceTheme,
  surfaceTheme,
  setTierFilter,
  tierFilter,
  handleResetCardPositions,
  setMinimapOverride,
  showMinimap,
  settings,
  saveSettings,
  openKeysOrSupport,
  openRail,
  aiReady,
  handleReturnHome,
  activeStepIndex,
  isolatedBranchId,
  selectedNode,
  setIsolatedBranchId,
  handleChangeDensity,
  expandedSources,
  boardDensity,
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
  viewportRef,
  zoomBy,
  fitBounds,
  liveBounds,
  zoomLabelRef,
}: BoardDockProps) {
  return (
    <>
      {(
        <div
          ref={dockRef}
          className="pointer-events-none fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 md:flex flex-col items-center gap-2"
        >
          {/* Upward Dock Popovers */}
          {dockMenu === 'hops' && (
            <div
              data-scrollable="true"
              className={`pointer-events-auto w-[320px] max-h-72 overflow-y-auto rounded-2xl border p-2 shadow-2xl ${
                isPaper
                  ? 'border-stone-300 bg-white text-zinc-900'
                  : 'border-hairline bg-slatecard text-zinc-100'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Investigation Hops ({trail.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDockMenu(null);
                    setTourActive((t) => !t);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                    tourActive
                      ? 'border-tealrecord/60 bg-tealrecord/15 text-tealrecord'
                      : isPaper
                        ? 'border-stone-300 bg-stone-100 text-zinc-800'
                        : 'border-hairline bg-obsidian text-zinc-200 hover:border-amberlink/50'
                  }`}
                >
                  {tourActive ? (
                    <>
                      <Pause className="h-3 w-3" /> Stop Tour
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 text-amberlink" /> Tour
                    </>
                  )}
                </button>
              </div>
              <div className="space-y-1">
                {trail.map((step, idx) => {
                  const active = activeStep?.id === step.id;
                  return (
                    <div
                      key={step.id}
                      className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 text-xs ${
                        active
                          ? isPaper
                            ? 'border-amberlink bg-amber-50 text-amber-900 font-semibold'
                            : 'border-amberlink/60 bg-obsidian text-amber-200 font-semibold'
                          : isPaper
                            ? 'border-stone-200 bg-stone-50 text-zinc-700 hover:border-stone-300'
                            : 'border-hairline/70 bg-obsidian/60 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTourActive(false);
                          setDockMenu(null);
                          goToHop(idx);
                        }}
                        className="min-w-0 flex-1 text-left truncate"
                      >
                        <span className="mr-1.5 font-mono text-[10px] opacity-60">
                          #{idx + 1}
                        </span>
                        {step.label}
                      </button>
                      {trail.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handlePruneBranch(step.id)}
                          title="Prune this branch"
                          className="rounded p-0.5 opacity-60 hover:opacity-100 hover:text-roselore"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {dockMenu === 'layout' && (
            <div
              data-scrollable="true"
              className={`pointer-events-auto w-[300px] space-y-3 rounded-2xl border p-3.5 shadow-2xl ${
                isPaper
                  ? 'border-stone-300 bg-white text-zinc-900'
                  : 'border-hairline bg-slatecard text-zinc-100'
              }`}
            >
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Board Layout
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'flow', label: 'Flow', icon: GitBranch },
                      { id: 'zones', label: 'Zones', icon: LayoutGrid },
                      { id: 'timeline', label: 'Timeline', icon: Clock },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = layoutMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          handleChangeLayoutMode(m.id);
                          setDockMenu(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${
                          active
                            ? isPaper
                              ? 'border-amberlink bg-amber-50 text-amber-900 font-semibold'
                              : 'border-amberlink bg-obsidian text-amber-200 font-semibold'
                            : isPaper
                              ? 'border-stone-300 bg-stone-50 text-zinc-700'
                              : 'border-hairline bg-obsidian text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-hairline/60 pt-3">
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Surface Theme
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSurfaceTheme('dark')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      surfaceTheme === 'dark'
                        ? 'border-amberlink bg-amberlink/15 text-amber-200 font-semibold'
                        : isPaper
                          ? 'border-stone-300 bg-stone-50 text-zinc-700'
                          : 'border-hairline bg-obsidian text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" /> Dark Slate
                  </button>
                  <button
                    type="button"
                    onClick={() => setSurfaceTheme('paper')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      surfaceTheme === 'paper'
                        ? 'border-tealrecord bg-teal-50 text-teal-900 font-semibold'
                        : 'border-hairline bg-obsidian text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" /> Clean Paper
                  </button>
                </div>
              </div>

              <div className="border-t border-hairline/60 pt-3">
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Isolate Provenance Tier
                </p>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'all', label: 'All Tiers' },
                      { id: 'primary', label: 'Primary' },
                      { id: 'community', label: 'Community' },
                      { id: 'archive', label: 'Archive' },
                      { id: 'scholarship', label: 'Scholarly' },
                      { id: 'open_web', label: 'Video / Web' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTierFilter(t.id)}
                      className={`rounded-md border px-2 py-1 text-[11px] transition ${
                        tierFilter === t.id
                          ? isPaper
                            ? 'border-amberlink bg-amber-100 text-amber-900 font-medium'
                            : 'border-amberlink/60 bg-amberlink/20 font-medium text-amber-200'
                          : isPaper
                            ? 'border-stone-300 bg-stone-50 text-zinc-600'
                            : 'border-hairline bg-obsidian text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-hairline/60 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    handleResetCardPositions();
                    setDockMenu(null);
                  }}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                    isPaper
                      ? 'border-stone-300 bg-stone-100 text-zinc-800 hover:border-amberlink'
                      : 'border-hairline bg-obsidian text-zinc-200 hover:border-amberlink/50'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5 text-amberlink" />
                  Reset Card Positions
                </button>
              </div>
            </div>
          )}

          {dockMenu === 'more' && (
            <div
              data-scrollable="true"
              className={`pointer-events-auto w-[250px] space-y-1 rounded-2xl border p-2 shadow-2xl ${
                isPaper
                  ? 'border-stone-300 bg-white text-zinc-900'
                  : 'border-hairline bg-slatecard text-zinc-100'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMinimapOverride((cur) => !(cur ?? trail.length > 1));
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <MapIcon className="h-3.5 w-3.5 text-amberlink" />
                  {showMinimap ? 'Hide Minimap' : 'Show Minimap'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTourActive((t) => !t);
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {tourActive ? (
                    <Pause className="h-3.5 w-3.5 text-tealrecord" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-amberlink" />
                  )}
                  {tourActive ? 'Stop Board Tour' : 'Play Board Tour'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextSpeed: SweepSpeedMode =
                    (settings.sweepSpeed ?? 'fast') === 'fast'
                      ? 'thorough'
                      : 'fast';
                  saveSettings({ ...settings, sweepSpeed: nextSpeed });
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-amberlink" />
                  Sweep Speed
                </span>
                <span className="font-mono text-[10px] text-amberlink">
                  {(settings.sweepSpeed ?? 'fast') === 'fast'
                    ? 'Fast (5.5s)'
                    : 'Thorough (9s)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  openKeysOrSupport('byok');
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-amberlink" />
                  API Keys &amp; Support
                </span>
                <span className="font-mono text-[10px] uppercase text-amberlink">
                  {settings.nanogptApiKey.trim() ? 'BYOK' : 'Open'}
                </span>
              </button>

              <button
                type="button"
                data-rail-trigger="true"
                onClick={() => {
                  openRail('engines', true);
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-tealrecord" />
                  AI &amp; Web Engines
                </span>
                <span className="font-mono text-[10px] opacity-65">
                  {aiReady ? 'AI' : 'Det'}
                </span>
              </button>

              <div className="my-1 border-t border-hairline/60" />

              <Link
                href="/"
                onClick={() => setDockMenu(null)}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                  isPaper ? 'hover:bg-stone-100' : 'hover:bg-obsidian'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                  Welcome &amp; Tour
                </span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  handleReturnHome();
                  setDockMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-roselore ${
                  isPaper ? 'hover:bg-rose-50' : 'hover:bg-obsidian'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Board &amp; Return Home
              </button>
            </div>
          )}

          {/* Single Unified Floating Pill Bar */}
          <div
            className={`pointer-events-auto flex items-center gap-1 rounded-full border px-2 py-1.5 text-xs shadow-2xl ${
              isPaper
                ? 'border-stone-300 bg-white text-zinc-900'
                : 'border-hairline bg-slatecard text-zinc-100'
            }`}
          >
            {/* 1. Branch / Hop Switcher */}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setTourActive(false);
                  const cur =
                    activeStepIndex >= 0 ? activeStepIndex : trail.length - 1;
                  goToHop(Math.max(0, cur - 1));
                }}
                disabled={(activeStepIndex >= 0 ? activeStepIndex : 0) <= 0}
                title="Previous hop (←)"
                className="rounded-full p-1.5 opacity-75 hover:opacity-100 disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setDockMenu((m) => (m === 'hops' ? null : 'hops'))
                }
                title="Switch or prune investigation hops"
                className={`inline-flex max-w-[165px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  dockMenu === 'hops'
                    ? 'border-amberlink/60 bg-amberlink/15 text-amberlink'
                    : isPaper
                      ? 'border-stone-200 bg-stone-100 text-zinc-800 hover:border-amberlink'
                      : 'border-hairline bg-obsidian text-zinc-200 hover:border-amberlink/50'
                }`}
              >
                <span className="font-mono text-[10px] text-amberlink">
                  #{(activeStepIndex >= 0 ? activeStepIndex : trail.length - 1) + 1}
                </span>
                <span className="truncate">
                  {activeStep?.label || 'Board'}
                </span>
                {trail.length > 1 && (
                  <span className="font-mono text-[10px] opacity-60">
                    /{trail.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTourActive(false);
                  const cur = activeStepIndex >= 0 ? activeStepIndex : 0;
                  goToHop(Math.min(trail.length - 1, cur + 1));
                }}
                disabled={
                  (activeStepIndex >= 0
                    ? activeStepIndex
                    : trail.length - 1) >=
                  trail.length - 1
                }
                title="Next hop (→)"
                className="rounded-full p-1.5 opacity-75 hover:opacity-100 disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 2. Contextual Branch Focus / Exit Pill */}
            {(isolatedBranchId || selectedNode) && (
              <>
                <span
                  className={`mx-0.5 h-4 w-px ${
                    isPaper ? 'bg-stone-300' : 'bg-hairline'
                  }`}
                />
                {isolatedBranchId ? (
                  <button
                    type="button"
                    onClick={() => setIsolatedBranchId(null)}
                    title="Show all cards & threads (Esc)"
                    className="inline-flex max-w-[150px] items-center gap-1 rounded-full border border-tealrecord/60 bg-tealrecord/15 px-2.5 py-1 text-[11px] font-semibold text-tealrecord hover:bg-tealrecord/25"
                  >
                    <Focus className="h-3 w-3 shrink-0" />
                    <span className="truncate">Focused</span>
                    <X className="h-3 w-3 shrink-0" />
                  </button>
                ) : (
                  selectedNode && (
                    <button
                      type="button"
                      onClick={() => setIsolatedBranchId(selectedNode.id)}
                      title="Isolate full lineage for this selected card (Shift+Click)"
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        isPaper
                          ? 'border-teal-600/40 bg-teal-50 text-teal-800 hover:bg-teal-100'
                          : 'border-tealrecord/45 bg-obsidian text-tealrecord hover:border-tealrecord'
                      }`}
                    >
                      <Focus className="h-3 w-3" />
                      <span>Focus</span>
                    </button>
                  )
                )}
              </>
            )}

            <span
              className={`mx-0.5 h-4 w-px ${
                isPaper ? 'bg-stone-300' : 'bg-hairline'
              }`}
            />

            {/* 3. Layout & Compact/Full Density */}
            <button
              type="button"
              onClick={() =>
                setDockMenu((m) => (m === 'layout' ? null : 'layout'))
              }
              title="Layout mode, Surface theme & Tier filter"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                dockMenu === 'layout' || tierFilter !== 'all'
                  ? 'bg-amberlink/15 text-amberlink'
                  : isPaper
                    ? 'text-zinc-700 hover:bg-stone-100'
                    : 'text-zinc-200 hover:bg-obsidian'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amberlink" />
              <span>
                {layoutMode === 'flow'
                  ? 'Flow'
                  : layoutMode === 'zones'
                    ? 'Zones'
                    : 'Timeline'}
              </span>
            </button>

            <div
              role="group"
              aria-label="Board lead cap"
              className={`inline-flex items-center rounded-full border p-0.5 font-mono text-[10px] font-semibold ${
                isPaper
                  ? 'border-stone-300 bg-stone-100'
                  : 'border-hairline bg-obsidian'
              }`}
            >
              <button
                type="button"
                onClick={() => handleChangeDensity('compact')}
                title={
                  expandedSources.size > 0
                    ? 'Reset all expanded sources back to compact 8 leads/hop'
                    : 'Compact view: top 8 leads per hop'
                }
                className={`rounded-full px-2 py-0.5 transition ${
                  boardDensity === 'compact' && expandedSources.size === 0
                    ? 'bg-amberlink/20 text-amberlink'
                    : boardDensity === 'compact' && expandedSources.size > 0
                      ? 'border border-amberlink/50 text-amber-200 hover:bg-amberlink/15'
                      : isPaper
                        ? 'text-zinc-500 hover:text-zinc-900'
                        : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                8{boardDensity === 'compact' && expandedSources.size > 0 ? '↺' : ''}
              </button>
              <button
                type="button"
                onClick={() => handleChangeDensity('expanded')}
                title="Expanded view: up to 16 leads per hop"
                className={`rounded-full px-2 py-0.5 transition ${
                  boardDensity === 'expanded'
                    ? 'bg-amberlink/20 text-amberlink'
                    : isPaper
                      ? 'text-zinc-500 hover:text-zinc-900'
                      : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                16
              </button>
            </div>

            <span
              className={`mx-0.5 h-4 w-px ${
                isPaper ? 'bg-stone-300' : 'bg-hairline'
              }`}
            />

            {/* 4. Quick Tools: Inline Spotlight, +Note, Link */}
            {spotlightOpen ? (
              <div
                className={`flex items-center gap-1 rounded-full border border-amberlink/60 px-2.5 py-0.5 ${
                  isPaper ? 'bg-stone-50' : 'bg-obsidian'
                }`}
              >
                <Search className="h-3 w-3 text-amberlink" />
                <input
                  ref={spotlightInputRef}
                  type="text"
                  value={spotlightQuery}
                  onChange={(e) => setSpotlightQuery(e.target.value)}
                  placeholder="Filter..."
                  className={`w-24 bg-transparent text-[11px] focus:outline-none ${
                    isPaper
                      ? 'text-zinc-900 placeholder:text-zinc-400'
                      : 'text-zinc-100 placeholder:text-zinc-500'
                  }`}
                />
                {hasSpotlight && (
                  <span className="font-mono text-[10px] text-amberlink">
                    {spotlightMatchIds.size}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSpotlightQuery('');
                    setSpotlightOpen(false);
                  }}
                  className="rounded-full p-0.5 text-zinc-400 hover:text-zinc-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSpotlightOpen(true);
                  setTimeout(() => spotlightInputRef.current?.focus(), 20);
                }}
                title="Filter cards on board (F)"
                className={`rounded-full p-1.5 transition ${
                  hasSpotlight
                    ? 'bg-amberlink/15 text-amberlink'
                    : isPaper
                      ? 'text-zinc-600 hover:bg-stone-100'
                      : 'text-zinc-300 hover:bg-obsidian'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => addAnalystNoteAt()}
              title="Drop Analyst Note card (or double-click canvas)"
              className={`rounded-full p-1.5 transition ${
                isPaper
                  ? 'text-zinc-600 hover:bg-stone-100'
                  : 'text-zinc-300 hover:bg-obsidian'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5 text-amberlink" />
            </button>

            <button
              type="button"
              onClick={() => {
                setLinkMode((v) => !v);
                setLinkSourceId(null);
              }}
              title="Draw custom connector link between two cards"
              className={`rounded-full p-1.5 transition ${
                linkMode
                  ? 'bg-tealrecord/20 text-tealrecord'
                  : isPaper
                    ? 'text-zinc-600 hover:bg-stone-100'
                    : 'text-zinc-300 hover:bg-obsidian'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
            </button>

            <span
              className={`mx-0.5 h-4 w-px ${
                isPaper ? 'bg-stone-300' : 'bg-hairline'
              }`}
            />

            {/* 5. Zoom - / % (Fit All R) / + */}
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => zoomBy(-0.15, 200)}
                title="Zoom out"
                className="rounded-full p-1.5 opacity-75 hover:opacity-100"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTourActive(false);
                  fitBounds(liveBounds, true);
                }}
                title="Fit entire board in view (R)"
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-mono text-[10px] font-medium transition ${
                  isPaper
                    ? 'text-zinc-700 hover:bg-stone-100'
                    : 'text-zinc-200 hover:bg-obsidian'
                }`}
              >
                <Maximize2 className="h-2.5 w-2.5 text-amberlink" />
                <span ref={zoomLabelRef} className="min-w-[32px] text-center">
                  {Math.round(viewportRef.current.zoom * 100)}%
                </span>
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.15, 200)}
                title="Zoom in"
                className="rounded-full p-1.5 opacity-75 hover:opacity-100"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <span
              className={`mx-0.5 h-4 w-px ${
                isPaper ? 'bg-stone-300' : 'bg-hairline'
              }`}
            />

            {/* 6. Overflow Menu */}
            <button
              type="button"
              onClick={() =>
                setDockMenu((m) => (m === 'more' ? null : 'more'))
              }
              title="More board options (Minimap, Tour, AI Engines, Clear)"
              className={`rounded-full p-1.5 transition ${
                dockMenu === 'more'
                  ? 'bg-amberlink/15 text-amberlink'
                  : isPaper
                    ? 'text-zinc-600 hover:bg-stone-100'
                    : 'text-zinc-300 hover:bg-obsidian'
              }`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
