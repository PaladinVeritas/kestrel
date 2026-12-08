'use client';

import React from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import type {
  AddonScope,
  BridgeEntity,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
  WorkspaceModeId,
  WorkspaceSheetSize,
  WorkspaceSheetTab,
} from '@/types/search';
import type { AddonDataset, AddonLeadItem } from '@/lib/board/addonData';
import type { LeadHint } from '@/lib/board/leadHints';
import type { RailCategory } from './ControlRail';
import { FileOrganizerTable } from './FileOrganizerTable';
import { TimelineAddonPanel } from './TimelineAddonPanel';
import { SheetBriefPanel } from './SheetBriefPanel';
import { SheetVaultsPanel } from './SheetVaultsPanel';

export interface WorkspaceSheetProps {
  activeTab: WorkspaceSheetTab | null;
  sheetSize: WorkspaceSheetSize;
  onToggleSize: () => void;
  onHide: () => void;
  onSwitchTab: (tab: WorkspaceSheetTab) => void;
  mobileMode?: boolean;
  mobileTopOffsetClass?: string;

  trail: TrailStep[];
  activeStep: TrailStep | null;
  activeStepIndex: number;
  dataset: AddonDataset;
  scope: AddonScope;
  onChangeScope: (next: AddonScope) => void;

  pinnedIds: Set<string>;
  copiedId: string | null;
  hasAiReady: boolean;
  hasWebEngineReady: boolean;
  workspaceMode: WorkspaceModeId;
  isSynthesizing: boolean;

  tierFilter: SourceTier | 'all';
  sourceFilter: SourceId | 'all';
  entityFilter: BridgeEntity | null;
  recordIdFilter: { label: string; ids: Set<string> } | null;
  onChangeTierFilter: (tier: SourceTier | 'all') => void;
  onChangeSourceFilter: (sid: SourceId | 'all') => void;
  onChangeEntityFilter: (ent: BridgeEntity | null) => void;
  onClearRecordIdFilter: () => void;

  selectedItemNodeId: string | null;
  onSelectItemNodeId: (nodeId: string | null) => void;
  onEraSpotlightChange: (orbitNodeIds: Set<string> | null) => void;

  onTogglePlaceLead: (stepId: string, record: SearchRecord) => void;
  onBulkPlaceLeads: (items: Array<{ stepId: string; record: SearchRecord }>) => void;
  onBulkRemoveLeads: (nodeIds: string[]) => void;
  onPlaceTopFromSource: (stepId: string, sourceId: SourceId, count?: number) => void;
  onTogglePinRecord: (record: SearchRecord) => void;
  onCopyCitation: (record: SearchRecord) => void;
  onLocateItem: (item: AddonLeadItem) => void;
  onSelectCitation: (recordIndex: number) => void;
  onBranchSearch: (
    query: string,
    lens?: SearchLens,
    opts?: {
      parentStepId?: string;
      spawnedFromNodeId?: string;
      spawnedFromLabel?: string;
      trailLabel?: string;
    },
  ) => void;
  onTriggerAiSynthesis?: () => void;
  onOpenUpgrade?: () => void;
  onOpenRailCategory: (cat: RailCategory) => void;
  getHintsForItem?: (item: AddonLeadItem) => LeadHint[];
  isHintLinked?: (anchorNodeId: string, hint: LeadHint) => boolean;
  onAcceptHint?: (anchorNodeId: string, hint: LeadHint) => void;
}

/**
 * Single unified hideable Workspace Sheet triggered from the bottom circular dock
 * (Files, Timeline, AI Brief, Vaults), keeping Orbit unobstructed at rest.
 */
export function WorkspaceSheet({
  activeTab,
  sheetSize,
  onToggleSize,
  onHide,
  onSwitchTab,
  mobileMode = false,
  mobileTopOffsetClass = 'top-[96px]',
  trail,
  activeStep,
  activeStepIndex,
  dataset,
  scope,
  onChangeScope,
  pinnedIds,
  copiedId,
  hasAiReady,
  hasWebEngineReady,
  workspaceMode,
  isSynthesizing,
  tierFilter,
  sourceFilter,
  entityFilter,
  recordIdFilter,
  onChangeTierFilter,
  onChangeSourceFilter,
  onChangeEntityFilter,
  onClearRecordIdFilter,
  selectedItemNodeId,
  onSelectItemNodeId,
  onEraSpotlightChange,
  onTogglePlaceLead,
  onBulkPlaceLeads,
  onBulkRemoveLeads,
  onPlaceTopFromSource,
  onTogglePinRecord,
  onCopyCitation,
  onLocateItem,
  onSelectCitation,
  onBranchSearch,
  onTriggerAiSynthesis,
  onOpenUpgrade,
  onOpenRailCategory,
  getHintsForItem,
  isHintLinked,
  onAcceptHint,
}: WorkspaceSheetProps) {
  if (!activeTab || !activeStep) return null;

  const response = activeStep.response;
  const viewTitle =
    activeTab === 'files'
      ? `Files · ${dataset.items.length} lead${dataset.items.length === 1 ? '' : 's'}`
      : activeTab === 'timeline'
        ? `Timeline · ${dataset.datedCount} dated`
        : activeTab === 'brief'
          ? response.synthesis
            ? 'AI Detective Brief'
            : 'Evidence Digest'
          : `Deep Vaults · ${response.deepLinks.length}`;

  const containerClass = mobileMode
    ? `animate-fade-up pointer-events-auto fixed inset-x-0 bottom-16 ${mobileTopOffsetClass} z-20 flex flex-col overflow-hidden bg-ink-950 text-ink-100`
    : `animate-fade-up pointer-events-auto fixed left-[64px] right-3 bottom-[72px] z-30 flex flex-col overflow-hidden rounded-2xl border border-ink-800 bg-ink-900/[0.97] text-ink-100 shadow-2xl backdrop-blur-xl transition-all duration-200 ${
        sheetSize === 'full' ? 'top-[58px]' : 'h-[44vh] min-h-[280px] max-h-[520px]'
      }`;

  return (
    <section
      aria-label={viewTitle}
      data-scrollable="true"
      className={containerClass}
    >
      {/* Minimal Context Header — Zero Duplicate View Tabs */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-ink-800 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md border border-ink-700/80 bg-ink-950 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-ink-200">
            #{(activeStepIndex >= 0 ? activeStepIndex : trail.length - 1) + 1} · {activeStep.label}
          </span>
          <h2 className="truncate text-xs font-semibold text-accent">
            {viewTitle}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!mobileMode && (
            <button
              type="button"
              onClick={onToggleSize}
              title={sheetSize === 'full' ? 'Shrink to Peek Orbit tray' : 'Expand to Full Screen'}
              className="inline-flex items-center gap-1.5 rounded-full border border-ink-800 bg-ink-950 px-2.5 py-1 text-[11px] font-medium text-ink-200 transition hover:border-accent/50 hover:text-accent"
            >
              {sheetSize === 'full' ? (
                <>
                  <Minimize2 className="h-3 w-3" />
                  <span>Peek Orbit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3" />
                  <span>Full Screen</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onHide}
            title="Hide back to Orbit (Esc)"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-ink-800 bg-ink-950 px-2.5 text-[11px] text-ink-300 transition hover:border-ink-600 hover:text-ink-50"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Hide</span>
          </button>
        </div>
      </header>

      {/* Active View Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'files' && (
          <FileOrganizerTable
            dataset={dataset}
            trail={trail}
            scope={scope}
            onChangeScope={onChangeScope}
            pinnedIds={pinnedIds}
            copiedId={copiedId}
            tierFilter={tierFilter}
            sourceFilter={sourceFilter}
            entityFilter={entityFilter}
            recordIdFilter={recordIdFilter}
            onChangeTierFilter={onChangeTierFilter}
            onChangeSourceFilter={onChangeSourceFilter}
            onChangeEntityFilter={onChangeEntityFilter}
            onClearRecordIdFilter={onClearRecordIdFilter}
            selectedItemNodeId={selectedItemNodeId}
            onSelectItemNodeId={onSelectItemNodeId}
            onTogglePlaceLead={onTogglePlaceLead}
            onBulkPlaceLeads={onBulkPlaceLeads}
            onBulkRemoveLeads={onBulkRemoveLeads}
            onPlaceTopFromSource={onPlaceTopFromSource}
            onTogglePinRecord={onTogglePinRecord}
            onCopyCitation={onCopyCitation}
            onLocateItem={onLocateItem}
            onBranchSearch={onBranchSearch}
            getHintsForItem={getHintsForItem}
            isHintLinked={isHintLinked}
            onAcceptHint={onAcceptHint}
          />
        )}

        {activeTab === 'timeline' && (
          <TimelineAddonPanel
            dataset={dataset}
            trail={trail}
            scope={scope}
            onChangeScope={onChangeScope}
            pinnedIds={pinnedIds}
            copiedId={copiedId}
            selectedItemNodeId={selectedItemNodeId}
            onSelectItemNodeId={onSelectItemNodeId}
            onEraSpotlightChange={onEraSpotlightChange}
            onTogglePlaceLead={onTogglePlaceLead}
            onTogglePinRecord={onTogglePinRecord}
            onCopyCitation={onCopyCitation}
            onLocateItem={onLocateItem}
            onBranchSearch={onBranchSearch}
            onJumpToEntityInFiles={(ent) => {
              onChangeEntityFilter(ent);
              onSwitchTab('files');
            }}
            getHintsForItem={getHintsForItem}
            isHintLinked={isHintLinked}
            onAcceptHint={onAcceptHint}
          />
        )}

        {activeTab === 'brief' && (
          <SheetBriefPanel
            activeStep={activeStep}
            hasAiReady={hasAiReady}
            hasWebEngineReady={hasWebEngineReady}
            isSynthesizing={isSynthesizing}
            onTriggerAiSynthesis={onTriggerAiSynthesis}
            onOpenUpgrade={onOpenUpgrade}
            onOpenRailCategory={onOpenRailCategory}
            onSelectCitation={onSelectCitation}
            onFilterFilesByTier={(tier) => {
              onChangeTierFilter(tier);
              onChangeSourceFilter('all');
              onChangeEntityFilter(null);
              onClearRecordIdFilter();
              onSwitchTab('files');
            }}
            onFilterFilesByEntity={(ent) => {
              onChangeEntityFilter(ent);
              onChangeTierFilter('all');
              onChangeSourceFilter('all');
              onClearRecordIdFilter();
              onSwitchTab('files');
            }}
            onOpenVaults={() => onSwitchTab('vaults')}
            onBranchSearch={onBranchSearch}
          />
        )}

        {activeTab === 'vaults' && (
          <SheetVaultsPanel
            response={response}
            workspaceMode={workspaceMode}
          />
        )}
      </div>
    </section>
  );
}
