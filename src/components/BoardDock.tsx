'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Focus,
  GitBranch,
  Globe,
  Info,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Table2,
  Trash2,
  Vault,
  X,
} from 'lucide-react';
import type {
  BoardNode,
  ConstellationDepth,
  SourceTier,
  TrailStep,
  WorkspaceSheetTab,
} from '@/types/search';
import type { ViewportState } from '@/lib/board/viewport';
import { sanitizeExternalUrl } from '@/lib/security';
import { SOURCE_ICON, TIER_ICON } from './boardIcons';

export type DockMenu = 'hops' | 'spotlight' | 'more' | null;

const TIER_FILTERS = [
  { id: 'all', label: 'All Tiers' },
  { id: 'primary', label: 'Primary' },
  { id: 'community', label: 'Community' },
  { id: 'archive', label: 'Archive' },
  { id: 'scholarship', label: 'Scholarly' },
  { id: 'open_web', label: 'Deep / Web' },
] as const;

export interface BoardDockProps {
  dockRef: RefObject<HTMLDivElement | null>;
  dockMenu: DockMenu;
  setDockMenu: Dispatch<SetStateAction<DockMenu>>;
  trail: TrailStep[];
  activeStep: TrailStep | null;
  activeStepIndex: number;
  goToHop: (idx: number) => void;
  onPruneTrailStep: (stepId: string) => void;

  // Contextual branch focus & selection tray
  isolatedBranchId: string | null;
  selectedNode: BoardNode | null;
  setIsolatedBranchId: Dispatch<SetStateAction<string | null>>;
  constellationDepth: ConstellationDepth;
  onChangeConstellationDepth: (depth: ConstellationDepth) => void;
  hopStatsSummary?: string;
  onClearSelection: () => void;
  onInspectSelected: (node: BoardNode) => void;
  onBranchSelected: (node: BoardNode) => void;
  onRemoveSelectedLead: (node: BoardNode) => void;
  onToggleSelectedHints: (node: BoardNode) => void;
  selectedUnlinkedHintCount?: number;
  selectedHintsOpen?: boolean;
  onPeekSelectedSource: (node: BoardNode) => void;
  onPlaceTopSelectedSource: (node: BoardNode) => void;
  onToggleSelectedTierCollapse: (node: BoardNode) => void;
  onOpenContextFiles: () => void;

  // Merged canvas tools (Spotlight, Analyst Note, Link Mode)
  spotlightInputRef: RefObject<HTMLInputElement | null>;
  spotlightQuery: string;
  setSpotlightQuery: Dispatch<SetStateAction<string>>;
  hasSpotlight: boolean;
  spotlightMatchIds: Set<string>;
  tierFilter: SourceTier | 'all';
  setTierFilter: Dispatch<SetStateAction<SourceTier | 'all'>>;
  addAnalystNoteAt: (bx?: number, by?: number) => void;
  linkMode: boolean;
  setLinkMode: Dispatch<SetStateAction<boolean>>;
  setLinkSourceId: Dispatch<SetStateAction<string | null>>;

  // Unified Workspace Sheet circular icon triggers
  activeSheetTab: WorkspaceSheetTab | null;
  onToggleSheetTab: (tab: WorkspaceSheetTab) => void;
  filesCount: number;
  datedCount: number;
  vaultsCount: number;
  aiReady: boolean;
  isSynthesizing: boolean;
  briefUnread: boolean;

  // Viewport & Overflow
  setTourActive: Dispatch<SetStateAction<boolean>>;
  tourActive: boolean;
  setMinimapOverride: Dispatch<SetStateAction<boolean | null>>;
  showMinimap: boolean;
  handleReturnHome: () => void;
  viewportRef: RefObject<ViewportState>;
  zoomBy: (delta: number, durationMs: number) => void;
  fitBounds: (b: { minX: number; minY: number; maxX: number; maxY: number }, animate?: boolean) => void;
  liveBounds: { minX: number; minY: number; maxX: number; maxY: number };
  zoomLabelRef: RefObject<HTMLSpanElement | null>;
}

const CIRCLE_BASE =
  'relative flex h-8 w-8 items-center justify-center rounded-full border transition';
const CIRCLE_IDLE =
  'border-transparent text-ink-300 hover:bg-ink-950 hover:text-ink-50';
const CIRCLE_ACTIVE =
  'border-accent/60 bg-accent/15 text-accent shadow-[0_0_12px_rgba(45,212,191,0.18)]';

const DEPTH_MODES: ReadonlyArray<{ id: ConstellationDepth; label: string; title: string }> = [
  { id: 'icons', label: 'Icons', title: 'Ring 1 only: Tier Icon Medallions' },
  { id: 'sources', label: 'Sources', title: 'Rings 1–2: Tiers + Circular Source Orbs' },
  { id: 'stars', label: 'Stars', title: 'Full 3-Ring Star Map including Placed Leads' },
];

/**
 * Single merged bottom floating command dock with Contextual Selection Action Tray,
 * Constellation Depth Toggle, Hops, Canvas tools, Context-aware Workspace Sheet
 * triggers, and Zoom/Fit controls.
 */
export function BoardDock({
  dockRef,
  dockMenu,
  setDockMenu,
  trail,
  activeStep,
  activeStepIndex,
  goToHop,
  onPruneTrailStep,
  isolatedBranchId,
  selectedNode,
  setIsolatedBranchId,
  constellationDepth,
  onChangeConstellationDepth,
  hopStatsSummary,
  onClearSelection,
  onInspectSelected,
  onBranchSelected,
  onRemoveSelectedLead,
  onToggleSelectedHints,
  selectedUnlinkedHintCount,
  selectedHintsOpen,
  onPeekSelectedSource,
  onPlaceTopSelectedSource,
  onToggleSelectedTierCollapse,
  onOpenContextFiles,
  spotlightInputRef,
  spotlightQuery,
  setSpotlightQuery,
  hasSpotlight,
  spotlightMatchIds,
  tierFilter,
  setTierFilter,
  addAnalystNoteAt,
  linkMode,
  setLinkMode,
  setLinkSourceId,
  activeSheetTab,
  onToggleSheetTab,
  filesCount,
  datedCount,
  vaultsCount,
  aiReady,
  isSynthesizing,
  briefUnread,
  setTourActive,
  tourActive,
  setMinimapOverride,
  showMinimap,
  handleReturnHome,
  viewportRef,
  zoomBy,
  fitBounds,
  liveBounds,
  zoomLabelRef,
}: BoardDockProps) {
  const filterActive = hasSpotlight || tierFilter !== 'all';
  const showSelectionTray =
    !dockMenu &&
    selectedNode !== null &&
    (selectedNode.type === 'record' ||
      selectedNode.type === 'source_leaf' ||
      selectedNode.type === 'source');
  const hasContextFilesTarget =
    selectedNode !== null &&
    (selectedNode.type === 'source' || selectedNode.type === 'source_leaf') &&
    typeof selectedNode.count === 'number';
  const displayFilesCount = hasContextFilesTarget ? selectedNode.count! : filesCount;

  const selectedSafeUrl =
    selectedNode?.type === 'record' && selectedNode.record
      ? sanitizeExternalUrl(selectedNode.record.url)
      : undefined;

  return (
    <div
      ref={dockRef}
      className="pointer-events-none fixed bottom-3.5 left-1/2 z-40 hidden -translate-x-1/2 md:flex flex-col items-center gap-2"
    >
      {/* Contextual Selection Action Tray (Glides up above Dock when a Star, Source Orb, or Tier is selected) */}
      {showSelectionTray && selectedNode && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="animate-fade-up pointer-events-auto flex max-w-[min(820px,calc(100vw-88px))] items-center gap-3 rounded-2xl border border-white/[0.12] bg-[#0D1018]/[0.96] py-2 pl-3.5 pr-2.5 text-ink-100 shadow-[0_20px_50px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
        >
          {/* Left node summary */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {selectedNode.type === 'record' && (
              <span
                style={{
                  color: selectedNode.color,
                  borderColor: selectedNode.color,
                  backgroundColor: `${selectedNode.color}1C`,
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] font-mono text-[10px] font-bold tabular-nums"
              >
                #{selectedNode.recordIndex}
              </span>
            )}
            {selectedNode.type === 'source_leaf' &&
              (() => {
                const Icon = selectedNode.sourceId
                  ? SOURCE_ICON[selectedNode.sourceId] ?? FileText
                  : FileText;
                return (
                  <span
                    style={{
                      color: selectedNode.color,
                      borderColor: selectedNode.color,
                      backgroundColor: `${selectedNode.color}1C`,
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px]"
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  </span>
                );
              })()}
            {selectedNode.type === 'source' &&
              (() => {
                const Icon = selectedNode.tier ? TIER_ICON[selectedNode.tier] : Globe;
                return (
                  <span
                    style={{
                      color: selectedNode.color,
                      borderColor: selectedNode.color,
                      backgroundColor: `${selectedNode.color}1C`,
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px]"
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                );
              })()}

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">
                {selectedNode.type === 'record' && selectedNode.record
                  ? selectedNode.record.title
                  : selectedNode.label}
              </p>
              <p className="truncate font-mono text-[10px] text-[#8E95A4]">
                {selectedNode.type === 'record' && selectedNode.record
                  ? [
                      selectedNode.record.sourceName,
                      selectedNode.record.date ? selectedNode.record.date.slice(0, 10) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : selectedNode.type === 'source_leaf'
                    ? `${selectedNode.count ?? 0} leads · ${selectedNode.placedCount ?? 0} placed as stars`
                    : `${selectedNode.count ?? 0} leads · ${selectedNode.podSources?.length ?? 0} active sources`}
              </p>
            </div>
          </div>

          {/* Right contextual actions */}
          <div className="flex shrink-0 items-center gap-1.5">
            {selectedNode.type === 'record' && (
              <>
                <button
                  type="button"
                  onClick={() => onInspectSelected(selectedNode)}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-accent/45 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-[#06070A]"
                >
                  <Info className="h-3 w-3" />
                  Inspect
                </button>
                {selectedUnlinkedHintCount !== undefined && selectedUnlinkedHintCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onToggleSelectedHints(selectedNode)}
                    className={`inline-flex items-center gap-1 rounded-[9px] border px-2.5 py-1.5 font-mono text-[10.5px] font-semibold transition ${
                      selectedHintsOpen
                        ? 'border-accent bg-accent text-[#06070A]'
                        : 'border-accent/45 bg-accent/15 text-accent hover:bg-accent/25'
                    }`}
                  >
                    <Link2 className="h-3 w-3" />
                    {selectedUnlinkedHintCount} Link{selectedUnlinkedHintCount === 1 ? '' : 's'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onBranchSelected(selectedNode)}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.11] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-ink-200 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                >
                  <GitBranch className="h-3 w-3" />
                  Branch
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIsolatedBranchId((cur) =>
                      cur === selectedNode.id ? null : selectedNode.id,
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-[9px] border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    isolatedBranchId === selectedNode.id
                      ? 'border-accent bg-accent text-[#06070A]'
                      : 'border-white/[0.11] bg-white/[0.04] text-ink-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  <Focus className="h-3 w-3" />
                  {isolatedBranchId === selectedNode.id ? 'Focused' : 'Focus'}
                </button>
                {selectedSafeUrl && (
                  <a
                    href={selectedSafeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.11] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-ink-200 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                  >
                    Open
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  title="Remove star from constellation (stays in Files)"
                  onClick={() => onRemoveSelectedLead(selectedNode)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[9px] border border-white/[0.1] bg-white/[0.03] text-[#8E95A4] transition hover:border-danger-dark/50 hover:bg-danger-dark/15 hover:text-danger-dark"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {selectedNode.type === 'source_leaf' && (
              <>
                <button
                  type="button"
                  onClick={() => onPeekSelectedSource(selectedNode)}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-accent/45 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-[#06070A]"
                >
                  Peek Leads
                </button>
                <button
                  type="button"
                  onClick={() => onPlaceTopSelectedSource(selectedNode)}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.11] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-ink-200 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                  Place Top 3
                </button>
                <button
                  type="button"
                  onClick={onOpenContextFiles}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.11] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-ink-200 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  Files
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIsolatedBranchId((cur) =>
                      cur === selectedNode.id ? null : selectedNode.id,
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-[9px] border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    isolatedBranchId === selectedNode.id
                      ? 'border-accent bg-accent text-[#06070A]'
                      : 'border-white/[0.11] bg-white/[0.04] text-ink-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  <Focus className="h-3 w-3" />
                  {isolatedBranchId === selectedNode.id ? 'Focused' : 'Focus'}
                </button>
                <button
                  type="button"
                  title="Close selection"
                  onClick={onClearSelection}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[9px] border border-white/[0.1] bg-white/[0.03] text-[#8E95A4] transition hover:border-white/25 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {selectedNode.type === 'source' && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleSelectedTierCollapse(selectedNode)}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-accent/45 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-[#06070A]"
                >
                  {selectedNode.podCollapsed ? 'Expand Branch' : 'Collapse Branch'}
                </button>
                <button
                  type="button"
                  onClick={onOpenContextFiles}
                  className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.11] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-ink-200 transition hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  Files
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIsolatedBranchId((cur) =>
                      cur === selectedNode.id ? null : selectedNode.id,
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-[9px] border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    isolatedBranchId === selectedNode.id
                      ? 'border-accent bg-accent text-[#06070A]'
                      : 'border-white/[0.11] bg-white/[0.04] text-ink-200 hover:border-white/25 hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  <Focus className="h-3 w-3" />
                  {isolatedBranchId === selectedNode.id ? 'Focused' : 'Focus'}
                </button>
                <button
                  type="button"
                  title="Close selection"
                  onClick={onClearSelection}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[9px] border border-white/[0.1] bg-white/[0.03] text-[#8E95A4] transition hover:border-white/25 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {/* Upward Popover: Hops (Canonical Hop Switcher & Inline Prune) */}
      {dockMenu === 'hops' && (
        <div
          data-scrollable="true"
          className="pointer-events-auto w-[320px] max-h-72 overflow-y-auto rounded-2xl border border-ink-line bg-ink-900 p-2 text-ink-100 shadow-2xl"
        >
          <p className="mb-1.5 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-ink-400">
            Investigation hops ({trail.length})
          </p>
          <div className="space-y-1">
            {trail.map((step, idx) => {
              const active = activeStep?.id === step.id;
              return (
                <div
                  key={step.id}
                  className={`flex items-center rounded-xl border transition ${
                    active
                      ? 'border-accent/50 bg-ink-950 text-ink-50 font-semibold'
                      : 'border-ink-line/70 bg-ink-950/60 text-ink-300 hover:border-ink-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTourActive(false);
                      setDockMenu(null);
                      goToHop(idx);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 px-2.5 py-1.5 text-left text-xs"
                  >
                    <span className="font-mono text-[10px] opacity-60">#{idx + 1}</span>
                    <span className="truncate">{step.label}</span>
                    <span className="ml-auto shrink-0 font-mono text-[10px] opacity-55">
                      {step.response.records.length}
                    </span>
                  </button>
                  {trail.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPruneTrailStep(step.id);
                      }}
                      title="Remove this hop and its descendants"
                      aria-label={`Remove hop ${idx + 1}`}
                      className="mr-1.5 shrink-0 rounded-full p-1 text-ink-500 transition hover:bg-ink-800 hover:text-danger-dark"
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

      {/* Upward Popover: Spotlight Filter */}
      {dockMenu === 'spotlight' && (
        <div className="pointer-events-auto w-[300px] space-y-2 rounded-2xl border border-ink-line bg-ink-900 p-2.5 text-ink-100 shadow-2xl">
          <div className="flex items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-950 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-accent" />
            <input
              ref={spotlightInputRef}
              type="text"
              value={spotlightQuery}
              onChange={(e) => setSpotlightQuery(e.target.value)}
              placeholder="Spotlight cards on Orbit..."
              className="min-w-0 flex-1 bg-transparent text-xs text-ink-100 placeholder:text-ink-500 focus:outline-none"
            />
            {hasSpotlight && (
              <span className="font-mono text-[10px] text-accent">
                {spotlightMatchIds.size}
              </span>
            )}
            <button
              type="button"
              title="Clear spotlight filter"
              onClick={() => {
                setSpotlightQuery('');
                setTierFilter('all');
                setDockMenu(null);
              }}
              className="rounded-full p-0.5 text-ink-400 hover:text-ink-100"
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
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                  tierFilter === t.id
                    ? 'border-accent/60 bg-accent/15 font-medium text-accent'
                    : 'border-ink-line bg-ink-950 text-ink-400 hover:text-ink-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Upward Popover: Overflow Menu */}
      {dockMenu === 'more' && (
        <div
          data-scrollable="true"
          className="pointer-events-auto w-[240px] space-y-1 rounded-2xl border border-ink-line bg-ink-900 p-2 text-ink-100 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              setMinimapOverride((cur) => !(cur ?? trail.length > 1));
              setDockMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs hover:bg-ink-950"
          >
            <MapIcon className="h-3.5 w-3.5 text-ink-200" />
            <span>{showMinimap ? 'Hide Minimap' : 'Show Minimap'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTourActive((t) => !t);
              setDockMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs hover:bg-ink-950"
          >
            {tourActive ? (
              <Pause className="h-3.5 w-3.5 text-accent" />
            ) : (
              <Play className="h-3.5 w-3.5 text-ink-200" />
            )}
            <span>{tourActive ? 'Stop Board Tour' : 'Play Board Tour'}</span>
          </button>

          <div className="my-1 border-t border-ink-line/60" />

          <button
            type="button"
            onClick={() => {
              handleReturnHome();
              setDockMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-danger-dark hover:bg-ink-950"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Board &amp; Home</span>
          </button>
        </div>
      )}

      {/* Single Unified Merged Pill Bar */}
      <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.09] bg-[#0C0E14]/92 px-2 py-1.5 text-xs text-ink-100 shadow-[0_18px_44px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-lg">
        {/* 1. Hop Switcher */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setTourActive(false);
              const cur = activeStepIndex >= 0 ? activeStepIndex : trail.length - 1;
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
            onClick={() => setDockMenu((m) => (m === 'hops' ? null : 'hops'))}
            title="Switch or prune investigation hops"
            className={`inline-flex max-w-[196px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              dockMenu === 'hops'
                ? 'border-accent/60 bg-accent/15 text-accent'
                : 'border-ink-line bg-ink-950 text-ink-200 hover:border-ink-600'
            }`}
          >
            <span className="font-mono text-[10px] text-accent">
              #{(activeStepIndex >= 0 ? activeStepIndex : trail.length - 1) + 1}
            </span>
            <span className="truncate">{activeStep?.label || 'Orbit'}</span>
            {hopStatsSummary && (
              <span className="hidden lg:inline shrink-0 font-mono text-[9.5px] text-[#7E8796]">
                · {hopStatsSummary}
              </span>
            )}
            {trail.length > 1 && (
              <span className="font-mono text-[10px] opacity-60">/{trail.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setTourActive(false);
              const cur = activeStepIndex >= 0 ? activeStepIndex : 0;
              goToHop(Math.min(trail.length - 1, cur + 1));
            }}
            disabled={(activeStepIndex >= 0 ? activeStepIndex : trail.length - 1) >= trail.length - 1}
            title="Next hop (→)"
            className="rounded-full p-1.5 opacity-75 hover:opacity-100 disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Constellation Depth Toggle */}
        <span className="mx-0.5 h-4 w-px bg-ink-line" />
        <div
          role="group"
          aria-label="Constellation depth"
          className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.08] bg-[#07080C] p-0.5"
        >
          {DEPTH_MODES.map((m) => {
            const active = constellationDepth === m.id;
            return (
              <button
                key={m.id}
                type="button"
                title={m.title}
                aria-pressed={active}
                onClick={() => onChangeConstellationDepth(m.id)}
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                  active
                    ? 'bg-accent/15 font-bold text-accent ring-1 ring-inset ring-accent/35'
                    : 'font-medium text-[#8E95A4] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Contextual Branch Focus Pill (shown when focused without selection tray) */}
        {isolatedBranchId && !showSelectionTray && (
          <>
            <span className="mx-0.5 h-4 w-px bg-ink-line" />
            <button
              type="button"
              onClick={() => setIsolatedBranchId(null)}
              title="Show all stars & threads (Esc)"
              className="inline-flex max-w-[116px] items-center gap-1 rounded-full border border-accent/60 bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-accent hover:bg-accent/25"
            >
              <Focus className="h-3 w-3 shrink-0" />
              <span className="truncate">Focused</span>
              <X className="h-3 w-3 shrink-0" />
            </button>
          </>
        )}

        <span className="mx-1 h-4 w-px bg-ink-line" />

        {/* 2. Merged Canvas Tools (Circular Icons) */}
        <div className="flex items-center gap-1" role="group" aria-label="Orbit canvas tools">
          <button
            type="button"
            onClick={() => {
              setDockMenu((cur) => {
                const next = cur === 'spotlight' ? null : 'spotlight';
                if (next === 'spotlight') {
                  setTimeout(() => spotlightInputRef.current?.focus(), 20);
                }
                return next;
              });
            }}
            title="Spotlight filter on Orbit (F)"
            aria-pressed={dockMenu === 'spotlight' || filterActive}
            className={`${CIRCLE_BASE} ${
              dockMenu === 'spotlight' || filterActive ? CIRCLE_ACTIVE : CIRCLE_IDLE
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            {filterActive && (
              <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-accent" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              addAnalystNoteAt();
            }}
            title="Drop Analyst Note (or double-click canvas)"
            className={`${CIRCLE_BASE} ${CIRCLE_IDLE}`}
          >
            <StickyNote className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              setLinkMode((v) => !v);
              setLinkSourceId(null);
            }}
            title="Draw manual connector between two cards"
            aria-pressed={linkMode}
            className={`${CIRCLE_BASE} ${linkMode ? CIRCLE_ACTIVE : CIRCLE_IDLE}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="mx-1 h-4 w-px bg-ink-line" />

        {/* 3. Unified Workspace Sheet Triggers (Circular Icons — Sole View Switcher) */}
        <div className="flex items-center gap-1" role="group" aria-label="Workspace views">
          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              if (hasContextFilesTarget) {
                onOpenContextFiles();
              } else {
                onToggleSheetTab('files');
              }
            }}
            title={
              hasContextFilesTarget
                ? `Open Files filtered to ${selectedNode.label} (${selectedNode.count})`
                : 'File Organizer (O) — click again to hide'
            }
            aria-pressed={activeSheetTab === 'files'}
            className={`${CIRCLE_BASE} ${
              activeSheetTab === 'files' || hasContextFilesTarget ? CIRCLE_ACTIVE : CIRCLE_IDLE
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            {displayFilesCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-ink-800 bg-ink-950 px-1 font-mono text-[8.5px] font-semibold text-ink-200">
                {displayFilesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              onToggleSheetTab('timeline');
            }}
            title="Chronology Timeline (T) — click again to hide"
            aria-pressed={activeSheetTab === 'timeline'}
            className={`${CIRCLE_BASE} ${
              activeSheetTab === 'timeline' ? CIRCLE_ACTIVE : CIRCLE_IDLE
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {datedCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-ink-800 bg-ink-950 px-1 font-mono text-[8.5px] font-semibold text-ink-200">
                {datedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              onToggleSheetTab('brief');
            }}
            title={
              isSynthesizing
                ? 'Drafting AI Brief… (B)'
                : aiReady
                  ? 'AI Brief & Evidence Digest (B) — click again to hide'
                  : 'Evidence Digest & AI Brief (B) — click again to hide'
            }
            aria-pressed={activeSheetTab === 'brief'}
            className={`${CIRCLE_BASE} ${
              activeSheetTab === 'brief' ? CIRCLE_ACTIVE : CIRCLE_IDLE
            }`}
          >
            {aiReady || isSynthesizing ? (
              <Sparkles className={`h-3.5 w-3.5 ${isSynthesizing ? 'animate-pulse text-accent' : ''}`} />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {(briefUnread || aiReady || isSynthesizing) && (
              <span
                className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ${
                  isSynthesizing || briefUnread
                    ? 'bg-accent animate-pulse'
                    : 'bg-ok-dark'
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDockMenu(null);
              onToggleSheetTab('vaults');
            }}
            title="Deep Vault Launchers (V) — click again to hide"
            aria-pressed={activeSheetTab === 'vaults'}
            className={`${CIRCLE_BASE} ${
              activeSheetTab === 'vaults' ? CIRCLE_ACTIVE : CIRCLE_IDLE
            }`}
          >
            <Vault className="h-3.5 w-3.5" />
            {vaultsCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-ink-800 bg-ink-950 px-1 font-mono text-[8.5px] font-semibold text-ink-200">
                {vaultsCount}
              </span>
            )}
          </button>
        </div>

        <span className="mx-1 h-4 w-px bg-ink-line" />

        {/* 4. Zoom & Fit */}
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
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 font-mono text-[10px] font-medium text-ink-200 transition hover:bg-ink-950"
          >
            <Maximize2 className="h-2.5 w-2.5 text-ink-300" />
            <span ref={zoomLabelRef} className="min-w-[30px] text-center">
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

        <span className="mx-0.5 h-4 w-px bg-ink-line" />

        {/* 5. Overflow Menu */}
        <button
          type="button"
          onClick={() => setDockMenu((m) => (m === 'more' ? null : 'more'))}
          title="More: Minimap, Tour, Clear board"
          className={`${CIRCLE_BASE} ${dockMenu === 'more' ? CIRCLE_ACTIVE : CIRCLE_IDLE}`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
