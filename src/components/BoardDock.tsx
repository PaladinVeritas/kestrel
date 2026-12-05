'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { ChevronLeft, ChevronRight, Clock, Focus, GitBranch, LayoutGrid, Map as MapIcon, Maximize2, Minus, MoreHorizontal, Pause, Play, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { BoardDensityMode, BoardLayoutMode, BoardNode, TrailStep } from '@/types/search';
import type { ViewportState } from '@/lib/board/viewport';

export type DockMenu = 'hops' | 'view' | 'more' | null;

export interface BoardDockProps {
  dockRef: RefObject<HTMLDivElement | null>;
  dockMenu: DockMenu;
  trail: TrailStep[];
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  setTourActive: Dispatch<SetStateAction<boolean>>;
  tourActive: boolean;
  activeStep: TrailStep | null;
  goToHop: (idx: number) => void;
  layoutMode: BoardLayoutMode;
  handleChangeLayoutMode: (m: BoardLayoutMode) => void;
  setMinimapOverride: Dispatch<SetStateAction<boolean | null>>;
  showMinimap: boolean;
  handleReturnHome: () => void;
  activeStepIndex: number;
  isolatedBranchId: string | null;
  selectedNode: BoardNode | null;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  handleChangeDensity: (nextDensity: BoardDensityMode) => void;
  expandedSources: Set<string>;
  boardDensity: BoardDensityMode;
  viewportRef: RefObject<ViewportState>;
  zoomBy: (delta: number, durationMs: number) => void;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number; }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number; };
  zoomLabelRef: RefObject<HTMLSpanElement | null>;
}

export function BoardDock({
  dockRef,
  dockMenu,
  trail,
  setDockMenu,
  setTourActive,
  tourActive,
  activeStep,
  goToHop,
  layoutMode,
  handleChangeLayoutMode,
  setMinimapOverride,
  showMinimap,
  handleReturnHome,
  activeStepIndex,
  isolatedBranchId,
  selectedNode,
  setIsolatedBranchId,
  handleChangeDensity,
  expandedSources,
  boardDensity,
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
              className={`pointer-events-auto w-[320px] max-h-72 overflow-y-auto rounded-2xl border p-2 shadow-2xl border-ink-line bg-ink-900 text-ink-100`}
            >
              <p className="mb-1.5 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-ink-400">
                Jump to hop ({trail.length})
              </p>
              <div className="space-y-1">
                {trail.map((step, idx) => {
                  const active = activeStep?.id === step.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => {
                        setTourActive(false);
                        setDockMenu(null);
                        goToHop(idx);
                      }}
                      className={`block w-full truncate rounded-xl border px-2 py-1.5 text-left text-xs ${
                        active
                          ? 'border-ink-50/60 bg-ink-950 text-ink-50 font-semibold'
                          : 'border-ink-line/70 bg-ink-950/60 text-ink-300 hover:border-ink-600'
                      }`}
                    >
                      <span className="mr-1.5 font-mono text-[10px] opacity-60">
                        #{idx + 1}
                      </span>
                      {step.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 px-2 text-[10px] text-ink-500">
                Remove hops from Trail &amp; History in the left rail.
              </p>
            </div>
          )}

          {dockMenu === 'view' && (
            <div
              data-scrollable="true"
              className={`pointer-events-auto w-[300px] space-y-3 rounded-2xl border p-3.5 shadow-2xl border-ink-line bg-ink-900 text-ink-100`}
            >
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-400">
                  Board Layout
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'flow', label: 'Threads', icon: GitBranch },
                      { id: 'matrix', label: 'Matrix', icon: LayoutGrid },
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
                            ? 'border-ink-50 bg-ink-950 text-ink-50 font-semibold'
                            : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-ink-line/60 pt-3">
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-400">
                  Leads per hop
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleChangeDensity('compact')}
                    title={
                      expandedSources.size > 0
                        ? 'Also folds every source you expanded back to 8'
                        : 'Show the top 8 leads per hop'
                    }
                    className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                      boardDensity === 'compact' && expandedSources.size === 0
                        ? 'border-ink-50 bg-ink-950 text-ink-50 font-semibold'
                        : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    {boardDensity === 'compact' && expandedSources.size > 0
                      ? 'Back to 8 leads'
                      : '8 leads'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeDensity('expanded')}
                    title="Show up to 16 leads per hop"
                    className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                      boardDensity === 'expanded'
                        ? 'border-ink-50 bg-ink-950 text-ink-50 font-semibold'
                        : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                    }`}
                  >
                    16 leads
                  </button>
                </div>
              </div>
            </div>
          )}

          {dockMenu === 'more' && (
            <div
              data-scrollable="true"
              className={`pointer-events-auto w-[250px] space-y-1 rounded-2xl border p-2 shadow-2xl border-ink-line bg-ink-900 text-ink-100`}
            >
              <button
                type="button"
                onClick={() => {
                  setMinimapOverride((cur) => !(cur ?? trail.length > 1));
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs hover:bg-ink-950`}
              >
                <span className="inline-flex items-center gap-2">
                  <MapIcon className="h-3.5 w-3.5 text-ink-50" />
                  {showMinimap ? 'Hide Minimap' : 'Show Minimap'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTourActive((t) => !t);
                  setDockMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs hover:bg-ink-950`}
              >
                <span className="inline-flex items-center gap-2">
                  {tourActive ? (
                    <Pause className="h-3.5 w-3.5 text-ink-200" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-ink-50" />
                  )}
                  {tourActive ? 'Stop Board Tour' : 'Play Board Tour'}
                </span>
              </button>

              <div className="my-1 border-t border-ink-line/60" />

              <button
                type="button"
                onClick={() => {
                  handleReturnHome();
                  setDockMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-danger-dark hover:bg-ink-950`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Board &amp; Return Home
              </button>
            </div>
          )}

          {/* Single Unified Floating Pill Bar */}
          <div
            className={`pointer-events-auto flex items-center gap-1 rounded-full border px-2 py-1.5 text-xs shadow-2xl border-ink-line bg-ink-900 text-ink-100`}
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
                    ? 'border-ink-50/60 bg-ink-50/15 text-ink-50'
                    : 'border-ink-line bg-ink-950 text-ink-200 hover:border-ink-50/50'
                }`}
              >
                <span className="font-mono text-[10px] text-ink-50">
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
                  className={`mx-0.5 h-4 w-px bg-ink-line`}
                />
                {isolatedBranchId ? (
                  <button
                    type="button"
                    onClick={() => setIsolatedBranchId(null)}
                    title="Show all cards & threads (Esc)"
                    className="inline-flex max-w-[150px] items-center gap-1 rounded-full border border-ink-200/60 bg-ink-200/15 px-2.5 py-1 text-[11px] font-semibold text-ink-200 hover:bg-ink-200/25"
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
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition border-ink-200/45 bg-ink-950 text-ink-200 hover:border-ink-200`}
                    >
                      <Focus className="h-3 w-3" />
                      <span>Focus</span>
                    </button>
                  )
                )}
              </>
            )}

            <span
              className={`mx-0.5 h-4 w-px bg-ink-line`}
            />

            {/* 3. View: layout mode & leads per hop */}
            <button
              type="button"
              onClick={() =>
                setDockMenu((m) => (m === 'view' ? null : 'view'))
              }
              title="Board layout & leads per hop"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                dockMenu === 'view'
                  ? 'bg-ink-50/15 text-ink-50'
                  : 'text-ink-200 hover:bg-ink-950'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-ink-50" />
              <span>
                {layoutMode === 'flow'
                  ? 'Threads'
                  : layoutMode === 'matrix'
                    ? 'Matrix'
                    : 'Timeline'}
              </span>
            </button>

            <span
              className={`mx-0.5 h-4 w-px bg-ink-line`}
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
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-mono text-[10px] font-medium transition text-ink-200 hover:bg-ink-950`}
              >
                <Maximize2 className="h-2.5 w-2.5 text-ink-50" />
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
              className={`mx-0.5 h-4 w-px bg-ink-line`}
            />

            {/* 6. Overflow Menu */}
            <button
              type="button"
              onClick={() =>
                setDockMenu((m) => (m === 'more' ? null : 'more'))
              }
              title="More: Minimap, Tour, Clear board"
              className={`rounded-full p-1.5 transition ${
                dockMenu === 'more'
                  ? 'bg-ink-50/15 text-ink-50'
                  : 'text-ink-300 hover:bg-ink-950'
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
