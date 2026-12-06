'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronRight,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  GitBranch,
  GripVertical,
  HelpCircle,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Scale,
  ShieldCheck,
  Sparkles,
  UserSearch,
  Vault,
  X,
} from 'lucide-react';
import {
  BoardNode,
  BridgeEntity,
  DeepLink,
  FactCheckVerdict,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
  WorkspaceModeId,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { WORKSPACE_MODES } from '@/lib/modes';
import { sanitizeExternalUrl } from '@/lib/security';
import { detectOsintTarget } from '@/lib/osintDetect';
import { CitationText } from './CitationText';
import { EvidenceList } from './EvidenceList';
import type { TimelineBucket } from './TimelineStrip';
import { RailCategory } from './ControlRail';
import { WaybackCheckButton } from './WaybackCheckButton';
import { LinkExcerpt } from './LinkExcerpt';
import { explainEntityLink, shortReason } from '@/lib/board/linkReason';
import { LEAD_DRAG_TYPE } from '@/lib/board/orbitLayout';
import type { LeadHint } from '@/lib/board/leadHints';

export type DossierTab = 'brief' | 'evidence' | 'vaults' | 'card';

interface DossierDrawerProps {
  isOpen: boolean;
  isExpandedSplit: boolean;
  activeTab: DossierTab;
  onChangeTab: (tab: DossierTab) => void;
  onToggleExpandSplit: () => void;
  onClose: () => void;
  mobileMode?: boolean;
  mobileTopOffsetClass?: string;

  activeStep: TrailStep | null;
  selectedNode: BoardNode | null;
  boardNodeIds: Set<string>;
  /** Maps a hop's card id to the card that stands for it (Matrix/Timeline merge repeats). */
  resolveNodeId: (id: string) => string;
  pinnedIds: Set<string>;
  copiedId: string | null;
  hasAiReady: boolean;
  hasWebEngineReady: boolean;
  workspaceMode: WorkspaceModeId;

  sourceFilter: SourceId | 'all';
  onChangeSourceFilter: (sid: SourceId | 'all') => void;
  tierFilter: SourceTier | 'all';
  onChangeTierFilter: (tier: SourceTier | 'all') => void;
  entityFilter: BridgeEntity | null;
  onChangeEntityFilter: (ent: BridgeEntity | null) => void;
  yearFilter: TimelineBucket | null;
  onChangeYearFilter: (bucket: TimelineBucket | null) => void;
  highlightedRecordIndex: number | null;
  onHighlightRecordIndex: (idx: number | null) => void;

  onLocateCard: (cardId: string) => void;
  onSelectCard: (cardId: string) => void;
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
  onTogglePinRecord: (record: SearchRecord) => void;
  isLeadPlaced: (stepId: string, recordId: string) => boolean;
  onTogglePlaceLead: (stepId: string, record: SearchRecord) => void;
  onPlaceTopFromSource: (stepId: string, sourceId: SourceId, count?: number) => void;
  recordIdFilter: { label: string; ids: Set<string> } | null;
  onClearRecordIdFilter: () => void;
  /** Suggestions for the selected placed lead; empty otherwise. */
  leadHints: LeadHint[];
  isHintLinked: (hint: LeadHint) => boolean;
  onAcceptHint: (hint: LeadHint) => void;
  onTogglePinEntity: (entity: BridgeEntity) => void;
  onCopyCitation: (record: SearchRecord) => void;
  onOpenRailCategory: (cat: RailCategory) => void;
  isSynthesizing?: boolean;
  onTriggerAiSynthesis?: () => void;
  onOpenUpgrade?: (reason?: string) => void;
}

const VERDICT_META: Record<
  FactCheckVerdict,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  corroborated: {
    label: 'Corroborated',
    badgeClass: 'border-ok-dark/40 bg-ok-dark/10 text-ok-dark',
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
  mixed: {
    label: 'Mixed / Disputed',
    badgeClass: 'border-warn-dark/40 bg-warn-dark/10 text-warn-dark',
    icon: <Scale className="h-3.5 w-3.5" />,
  },
  lore_only: {
    label: 'Lore / Unverified',
    badgeClass: 'border-danger-dark/40 bg-danger-dark/10 text-danger-dark',
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
  insufficient: {
    label: 'Insufficient',
    badgeClass: 'border-ink-600 bg-ink-800/70 text-ink-300',
    icon: <HelpCircle className="h-3.5 w-3.5" />,
  },
};

const VAULT_GROUP_ORDER: DeepLink['category'][] = [
  'osint',
  'foia',
  'legal',
  'esoteric',
  'archive',
];

const VAULT_GROUP_LABELS: Record<DeepLink['category'], string> = {
  osint: 'OSINT, People & Public Registries',
  esoteric: 'Esoteric, Occult & Sacred Texts',
  foia: 'FOIA, Intelligence & Leaks',
  legal: 'Court Dockets & Legal Records',
  archive: 'Community, Video & Web Archives',
};

export function DossierDrawer({
  isOpen,
  isExpandedSplit,
  activeTab,
  onChangeTab,
  onToggleExpandSplit,
  onClose,
  mobileMode = false,
  mobileTopOffsetClass = 'top-14',
  activeStep,
  selectedNode,
  boardNodeIds,
  resolveNodeId,
  pinnedIds,
  copiedId,
  hasAiReady,
  hasWebEngineReady,
  workspaceMode,
  sourceFilter,
  onChangeSourceFilter,
  tierFilter,
  onChangeTierFilter,
  entityFilter,
  onChangeEntityFilter,
  yearFilter,
  onChangeYearFilter,
  highlightedRecordIndex,
  onHighlightRecordIndex,
  onLocateCard,
  onSelectCard,
  onBranchSearch,
  onTogglePinRecord,
  isLeadPlaced,
  onTogglePlaceLead,
  onPlaceTopFromSource,
  recordIdFilter,
  onClearRecordIdFilter,
  leadHints,
  isHintLinked,
  onAcceptHint,
  onTogglePinEntity,
  onCopyCitation,
  onOpenRailCategory,
  isSynthesizing = false,
  onTriggerAiSynthesis,
  onOpenUpgrade,
}: DossierDrawerProps) {
  const [queryPlanOpen, setQueryPlanOpen] = useState(false);
  const response = activeStep?.response ?? null;

  const activeOsintTarget = useMemo(
    () =>
      activeStep
        ? detectOsintTarget(activeStep.prompt, { lens: activeStep.lens })
        : null,
    [activeStep],
  );
  const showPeopleWebTip =
    activeOsintTarget?.kind === 'person' && !hasWebEngineReady;

  const caseMatchEntities = useMemo(
    () => (response?.graph.entities ?? []).filter((e) => e.inCaseFile),
    [response],
  );

  const combinedRabbitHoles = useMemo(() => {
    if (!response) return [];
    if (
      response.synthesis?.rabbitHoles &&
      response.synthesis.rabbitHoles.length > 0
    ) {
      return response.synthesis.rabbitHoles;
    }
    return response.deterministicRabbitHoles;
  }, [response]);

  const selectedSourceRecords = useMemo(() => {
    if (selectedNode?.type !== 'source' || !response) return [];
    if (selectedNode.podSources && selectedNode.tier) {
      return response.records.filter((r) => r.tier === selectedNode.tier);
    }
    return response.records.filter((r) => r.sourceId === selectedNode.sourceId);
  }, [selectedNode, response]);
  const unplacedSourceCount = activeStep
    ? selectedSourceRecords.filter((r) => !isLeadPlaced(activeStep.id, r.id)).length
    : 0;

  const selectedSourceAuthors = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of selectedSourceRecords) {
      for (const a of r.authors) {
        if (a && !seen.has(a)) {
          seen.add(a);
          out.push(a);
        }
      }
    }
    return out.slice(0, 6);
  }, [selectedSourceRecords]);

  const selectedEntityRecords = useMemo(() => {
    if (selectedNode?.type !== 'entity' || !selectedNode.entity || !response) {
      return [];
    }
    return response.records.filter((r) =>
      selectedNode.entity!.recordIds.includes(r.id),
    );
  }, [selectedNode, response]);

  const connectedEntitiesForSelectedRecord = useMemo(() => {
    if (selectedNode?.type !== 'record' || !selectedNode.record || !response) {
      return [];
    }
    return response.graph.entities.filter((e) =>
      e.recordIds.includes(selectedNode.record!.id),
    );
  }, [selectedNode, response]);

  if (!isOpen || !activeStep || !response) return null;

  const hasCardInspector = Boolean(selectedNode && selectedNode.type !== 'inquiry');
  const currentTab: DossierTab =
    activeTab === 'card' && !hasCardInspector ? 'brief' : activeTab;

  const handleCitationSelect = (recordIndex: number) => {
    const rec = response.records[recordIndex - 1];
    if (!rec) return;
    const cardId = resolveNodeId(`rec:${activeStep.id}:${rec.id}`);
    if (!mobileMode && boardNodeIds.has(cardId)) {
      onSelectCard(cardId);
      onLocateCard(cardId);
      return;
    }
    // Off-board record (#17+) or mobile view -> switch to Evidence list and scroll straight to record
    onChangeTierFilter('all');
    onChangeSourceFilter('all');
    onChangeEntityFilter(null);
    onChangeYearFilter(null);
    onHighlightRecordIndex(recordIndex);
    onChangeTab('evidence');
    setTimeout(() => {
      const el = document.getElementById(`record-${recordIndex}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const currentTabTitle =
    currentTab === 'brief'
      ? 'Detective Brief'
      : currentTab === 'evidence'
        ? `All Leads (${response.records.length})`
        : currentTab === 'vaults'
          ? `Deep Vaults (${response.deepLinks.length})`
          : 'Card Details';

  const cardSurfaceClass = mobileMode ? 'bg-ink-900' : 'bg-ink-950/70';
  const softCardSurfaceClass = mobileMode ? 'bg-ink-900' : 'bg-ink-950/65';
  const subtleCardSurfaceClass = mobileMode ? 'bg-ink-900' : 'bg-ink-950/60';
  const deepCardSurfaceClass = mobileMode ? 'bg-ink-900' : 'bg-ink-950/80';

  const containerClass = mobileMode
    ? `animate-fade-up pointer-events-auto fixed inset-x-0 bottom-16 ${mobileTopOffsetClass} z-20 flex flex-col overflow-hidden bg-ink-950 text-ink-100`
    : `animate-fade-up pointer-events-auto fixed bottom-0 right-0 top-0 z-40 flex flex-col overflow-hidden border-l border-ink-800 bg-ink-900 text-ink-100 shadow-2xl transition-all duration-200 ${
        isExpandedSplit
          ? 'w-[50vw] min-w-[440px] max-w-[800px]'
          : 'w-[380px] max-w-[calc(100vw-68px)]'
      }`;

  return (
    <aside
      data-scrollable="true"
      aria-label="Investigation Dossier and Briefings"
      className={containerClass}
    >
      {/* Top Header */}
      {mobileMode ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-ink-line bg-ink-900 px-3.5 py-2.5">
          <div className="min-w-0 flex items-center gap-2">
            {currentTab === 'card' && (
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 rounded-lg border border-ink-line bg-ink-950 px-2.5 py-1 text-xs font-medium text-ink-100 hover:border-ink-50/50"
              >
                ← Board
              </button>
            )}
            <span className="truncate text-xs font-semibold text-ink-100">
              {currentTabTitle}
            </span>
            <span className="truncate rounded border border-ink-50/40 bg-ink-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-50">
              {activeStep.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {currentTab === 'card' && selectedNode && (
              <button
                type="button"
                onClick={() => onLocateCard(selectedNode.id)}
                className="rounded-lg border border-ink-line bg-ink-950 px-2.5 py-1 font-mono text-[11px] font-medium text-ink-50 hover:border-ink-50/50"
              >
                Locate on Board
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-ink-800 px-4 py-3">
          <div className="min-w-0 flex items-center gap-2">
            <span className="truncate rounded-md border border-ink-700/80 bg-ink-850 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-ink-100">
              {activeStep.label}
            </span>
            <span className="shrink-0 font-mono text-[10.5px] text-ink-500">
              {response.records.length} leads
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {currentTab === 'card' && selectedNode && (
              <button
                type="button"
                onClick={() => onLocateCard(selectedNode.id)}
                className="rounded-lg border border-ink-800 bg-ink-850 px-2 py-1 font-mono text-[10px] text-ink-300 transition hover:border-ink-700 hover:text-ink-50"
              >
                Locate
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpandSplit}
              title={isExpandedSplit ? 'Dock to standard width' : 'Expand to 50/50 split screen'}
              className="rounded-lg border border-ink-800 bg-ink-850 p-1.5 text-ink-400 transition hover:border-ink-700 hover:text-ink-100"
            >
              {isExpandedSplit ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Dossier Drawer (B / Esc)"
              className="rounded-lg border border-ink-800 bg-ink-850 p-1.5 text-ink-400 transition hover:border-ink-700 hover:text-ink-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Desktop Segmented Pill Tabs (mobile uses bottom 4-tab bar) */}
      {!mobileMode && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-ink-800 bg-ink-900 px-4 py-2.5">
          <button
            type="button"
            onClick={() => onChangeTab('brief')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] transition ${
              currentTab === 'brief'
                ? 'border border-ink-700 bg-ink-850 font-semibold text-ink-50'
                : 'border border-transparent text-ink-400 hover:text-ink-200'
            }`}
          >
            <FileText className="h-3 w-3" />
            Brief
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('evidence')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] transition ${
              currentTab === 'evidence'
                ? 'border border-ink-700 bg-ink-850 font-semibold text-ink-50'
                : 'border border-transparent text-ink-400 hover:text-ink-200'
            }`}
          >
            <Layers className="h-3 w-3" />
            Leads ({response.records.length})
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('vaults')}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] transition ${
              currentTab === 'vaults'
                ? 'border border-ink-700 bg-ink-850 font-semibold text-ink-50'
                : 'border border-transparent text-ink-400 hover:text-ink-200'
            }`}
          >
            <Vault className="h-3 w-3" />
            Vaults ({response.deepLinks.length})
          </button>

          {hasCardInspector && (
            <button
              type="button"
              onClick={() => onChangeTab('card')}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] transition ${
                currentTab === 'card'
                  ? 'border border-ink-700 bg-ink-850 font-semibold text-ink-50'
                  : 'border border-transparent text-ink-400 hover:text-ink-200'
              }`}
            >
              <GitBranch className="h-3 w-3" />
              Card
            </button>
          )}
        </div>
      )}

      {/* Scrollable Body */}
      <div
        data-scrollable="true"
        className={`flex-1 overflow-y-auto p-4 space-y-5 ${mobileMode ? 'pb-6' : ''}`}
      >
        {/* TAB 1: BRIEF, FACT-CHECKS & RABBIT HOLES */}
        {currentTab === 'brief' && (
          <div className="space-y-4">
            {(response.queryPlan.usedAi ||
              response.queryPlan.esotericQuery !== response.queryPlan.coreQuery ||
              response.queryPlan.primaryQuery !== response.queryPlan.coreQuery) && (
              <div className={`rounded-xl border border-ink-line px-3 py-2 text-xs ${softCardSurfaceClass}`}>
                <button
                  type="button"
                  onClick={() => setQueryPlanOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ink-400">
                    Query Strategy · <span className="text-ink-50">{response.queryPlan.coreQuery}</span>
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-ink-500 transition-transform ${
                      queryPlanOpen ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                {queryPlanOpen && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-ink-line/70 pt-2">
                    <span className="rounded border border-ink-line bg-ink-900 px-2 py-0.5 font-mono text-[11px] text-ink-50">
                      {response.queryPlan.coreQuery}
                    </span>
                    {response.queryPlan.esotericQuery !==
                      response.queryPlan.coreQuery && (
                      <span className="rounded border border-ink-300/35 bg-ink-300/10 px-2 py-0.5 font-mono text-[11px] text-ink-200">
                        Esoteric: {response.queryPlan.esotericQuery}
                      </span>
                    )}
                    {response.queryPlan.primaryQuery !==
                      response.queryPlan.coreQuery && (
                      <span className="rounded border border-ink-200/35 bg-ink-200/10 px-2 py-0.5 font-mono text-[11px] text-ink-200">
                        Primary: {response.queryPlan.primaryQuery}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {response.precisionNote && (
              <div className="flex items-center gap-2 rounded-xl border border-ink-50/35 bg-ink-50/10 px-3.5 py-2.5 text-xs text-ink-50">
                <AlertTriangle className="h-4 w-4 shrink-0 text-ink-50" />
                <span>{response.precisionNote}</span>
              </div>
            )}

            {showPeopleWebTip && (
              <div className="rounded-xl border border-ink-200/35 bg-ink-200/10 p-3.5 text-xs text-ink-100">
                <div className="flex items-start gap-2.5">
                  <UserSearch className="mt-0.5 h-4 w-4 shrink-0 text-ink-200" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="leading-relaxed">
                      <strong>Everyday People OSINT Tip:</strong> LinkedIn,
                      Instagram, Facebook &amp; photography portfolios aren&apos;t
                      in public registries. Add a custom{' '}
                      <strong>Web Search API</strong> key in Settings to
                      pin them directly onto the board.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-rail-trigger="true"
                        onClick={() => onOpenRailCategory('engines')}
                        className="rounded-md border border-ink-200/50 bg-ink-950 px-2.5 py-1 text-[11px] font-medium text-ink-200 hover:bg-ink-900"
                      >
                        Configure Free Web Engine
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTab('vaults')}
                        className="rounded-md border border-ink-50/40 bg-ink-50/15 px-2.5 py-1 text-[11px] font-medium text-ink-50 hover:bg-ink-50/25"
                      >
                        Open Social Dork Vaults
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {caseMatchEntities.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-300/40 bg-ink-300/10 px-3.5 py-2.5 text-xs text-ink-100">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="h-4 w-4 shrink-0 text-ink-300" />
                  <span className="truncate">
                    <strong>Case Match:</strong>{' '}
                    {caseMatchEntities.map((e) => e.name).join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  data-rail-trigger="true"
                  onClick={() => onOpenRailCategory('cases')}
                  className="shrink-0 rounded-md border border-ink-300/40 bg-ink-950 px-2 py-1 text-[11px] font-medium hover:bg-ink-900"
                >
                  Open Case File
                </button>
              </div>
            )}

            {response.synthesis ? (
              <div className="space-y-4">
                <div className={`rounded-xl border border-ink-line p-4 ${cardSurfaceClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-line/70 pb-2.5">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-ink-50" />
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-200">
                        Detective Brief
                      </h3>
                    </div>
                    <span className="rounded-md border border-ink-line bg-ink-950 px-2 py-0.5 font-mono text-[10px] text-ink-400">
                      {response.synthesis.modelUsed &&
                      response.synthesis.modelUsed !== 'Built-in AI'
                        ? response.synthesis.modelUsed
                        : 'AI'}
                    </span>
                  </div>

                  <p className="mt-3 text-[13px] sm:text-sm leading-relaxed text-ink-200 whitespace-pre-line">
                    <CitationText
                      text={response.synthesis.brief}
                      records={response.records}
                      onSelectCitation={handleCitationSelect}
                    />
                  </p>
                </div>

                {mobileMode && response.records.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('evidence')}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-4 py-2.5 text-xs font-semibold text-ink-950 transition hover:bg-ink-200"
                  >
                    Browse All {response.records.length} Leads
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}

                {response.synthesis.factChecks.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                      Provenance &amp; Fact-Check Verdicts
                    </h4>
                    <div className="space-y-2">
                      {response.synthesis.factChecks.map((fc, idx) => {
                        const vMeta = VERDICT_META[fc.verdict];
                        return (
                          <div
                            key={idx}
                            className={`rounded-xl border border-ink-line p-3.5 ${softCardSurfaceClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${vMeta.badgeClass}`}
                              >
                                {vMeta.icon}
                                {vMeta.label}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {fc.citationIndices.map((ci) => (
                                  <button
                                    key={ci}
                                    type="button"
                                    onClick={() => handleCitationSelect(ci)}
                                    className="rounded border border-ink-50/40 bg-ink-50/10 px-1.5 py-0.5 font-mono text-[10px] text-ink-50 hover:bg-ink-50/25"
                                  >
                                    [{ci}]
                                  </button>
                                ))}
                              </div>
                            </div>
                            <p className="mt-2 text-xs font-semibold text-ink-100">
                              {fc.claim}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-ink-400">
                              {fc.explanation}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {response.synthesis.hiddenConnections.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                      Highlighted Cross-Document Links
                    </h4>
                    <div className="space-y-2">
                      {response.synthesis.hiddenConnections.map((hc, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-ink-50/25 bg-ink-50/[0.04] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink-50">
                              {hc.label}
                            </span>
                            <div className="flex gap-1">
                              {hc.citationIndices.map((ci) => (
                                <button
                                  key={ci}
                                  type="button"
                                  onClick={() => handleCitationSelect(ci)}
                                  className="rounded border border-ink-50/40 bg-ink-50/15 px-1.5 py-0.5 font-mono text-[10px] text-ink-50 hover:bg-ink-50/30"
                                >
                                  [{ci}]
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-300">
                            {hc.insight}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {isSynthesizing && (
                  <div
                    className={`rounded-xl border border-ink-50/45 p-3.5 text-xs ${
                      mobileMode ? 'bg-ink-900 text-ink-100' : 'bg-ink-50/10 text-ink-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-ink-50">
                      <Sparkles className="h-4 w-4 shrink-0 animate-pulse text-ink-50" />
                      <span>Drafting Grounded BYOK Detective Brief…</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                      Board leads, bridge entities, and Evidence Digest are ready while your AI key synthesizes.
                    </p>
                  </div>
                )}

                {response.deterministicDigest ? (
                  <div className={`space-y-3.5 rounded-xl border border-ink-line p-4 ${cardSurfaceClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-line/70 pb-2.5">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-ink-200" />
                        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-200">
                          Evidence Digest
                        </h3>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase ${
                          response.deterministicDigest.corroborationScore === 'high'
                            ? 'border-ok-dark/40 bg-ok-dark/10 text-ok-dark'
                            : response.deterministicDigest.corroborationScore === 'moderate'
                              ? 'border-warn-dark/40 bg-warn-dark/10 text-warn-dark'
                              : 'border-ink-line bg-ink-950 text-ink-400'
                        }`}
                      >
                        {response.deterministicDigest.corroborationScore === 'high'
                          ? 'High Corroboration'
                          : response.deterministicDigest.corroborationScore === 'moderate'
                            ? 'Moderate Corroboration'
                            : 'Early Lead'}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-ink-100">
                      {response.deterministicDigest.headline}
                    </p>
                    <p className="text-xs leading-relaxed text-ink-300">
                      {response.deterministicDigest.summary}
                    </p>

                    {response.deterministicDigest.modeInsights.length > 0 && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {response.deterministicDigest.modeInsights.map((ins) => (
                          <div
                            key={ins.label}
                            className="rounded-lg border border-ink-line bg-ink-950 px-2.5 py-2"
                          >
                            <p className="truncate font-mono text-[9px] uppercase tracking-wider text-ink-500">
                              {ins.label}
                            </p>
                            <p
                              className={`mt-0.5 truncate font-mono text-[11px] font-semibold ${
                                ins.tone === 'primary'
                                  ? 'text-tier-primary-dark'
                                  : ins.tone === 'amber'
                                    ? 'text-signal-dark'
                                    : ins.tone === 'violet'
                                      ? 'text-tier-archive-dark'
                                      : 'text-ink-200'
                              }`}
                            >
                              {ins.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {response.deterministicDigest.tierBreakdown.length > 0 && (
                      <div className="space-y-1.5 border-t border-ink-line/70 pt-2.5">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                          Source Tier Coverage
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {response.deterministicDigest.tierBreakdown.map((tb) => (
                            <button
                              key={tb.tier}
                              type="button"
                              onClick={() => {
                                onChangeTierFilter(tb.tier);
                                onChangeTab('evidence');
                              }}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition hover:opacity-90 ${TIER_META[tb.tier].badgeClass}`}
                            >
                              <span>{tb.label}</span>
                              <span className="font-mono opacity-80">{tb.count}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {response.deterministicDigest.topBridges.length > 0 && (
                      <div className="space-y-1.5 border-t border-ink-line/70 pt-2.5">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                          Cross-Source Bridge Entities
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {response.deterministicDigest.topBridges.map((br) => {
                            const fullEnt = response.graph.entities.find(
                              (e) => e.id === br.id,
                            );
                            return (
                              <button
                                key={br.id}
                                type="button"
                                onClick={() => {
                                  if (fullEnt) {
                                    onChangeEntityFilter(fullEnt);
                                    onChangeTab('evidence');
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-ink-50/35 bg-ink-950 px-2 py-0.5 text-[11px] text-ink-50 hover:border-ink-50"
                              >
                                <span>{br.name}</span>
                                <span className="font-mono text-[10px] text-ink-50">
                                  {br.sourceCount}s
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-ink-line px-3.5 py-3 text-xs ${cardSurfaceClass}`}>
                    <div className="flex items-center gap-2 text-ink-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-ink-200" />
                      <span>
                        Deterministic sweep: <strong>{response.records.length}</strong>{' '}
                        leads · <strong>{response.graph.entities.length}</strong> bridges
                      </span>
                    </div>
                  </div>
                )}

                {!hasAiReady ? (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200/35 p-3 text-xs ${cardSurfaceClass}`}
                  >
                    <div className="space-y-0.5">
                      <span className="font-medium text-ink-200">
                        Want LLM Briefs &amp; Fact-Checks? (Free BYOK)
                      </span>
                      <p className="text-[11px] text-ink-400">
                        Plug in OpenRouter, OpenAI, DeepSeek, Groq, or NanoGPT directly in your browser.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenUpgrade
                          ? onOpenUpgrade()
                          : onOpenRailCategory('engines')
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] font-semibold text-ink-950 hover:bg-ink-200"
                    >
                      Connect AI Key
                    </button>
                  </div>
                ) : (
                  !isSynthesizing &&
                  response.records.length > 0 &&
                  onTriggerAiSynthesis &&
                  (() => {
                    const aiWarn = response.warnings.find((w) =>
                      /byok ai synthesis|ai synthesis/i.test(w),
                    );
                    return aiWarn ? (
                      <div
                        className={`rounded-xl border border-danger-dark/45 p-3.5 text-xs ${
                          mobileMode
                            ? 'bg-ink-900 text-danger-dark'
                            : 'bg-danger-dark/10 text-danger-dark'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="font-semibold text-danger-dark">
                              AI Detective Brief Failed
                            </p>
                            <p className="text-[11px] leading-relaxed text-danger-dark/85">
                              {aiWarn}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={onTriggerAiSynthesis}
                            className="shrink-0 rounded-lg bg-ink-50 px-2.5 py-1 text-[11px] font-semibold text-ink-950 hover:bg-ink-200"
                          >
                            Retry AI Brief
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-50/40 p-3 text-xs ${cardSurfaceClass}`}
                      >
                        <span className="text-ink-300">
                          Ready to draft a grounded AI Detective Brief from these{' '}
                          <strong>{Math.min(response.records.length, 12)}</strong> top leads.
                        </span>
                        <button
                          type="button"
                          onClick={onTriggerAiSynthesis}
                          className="inline-flex items-center gap-1 rounded-lg bg-ink-50 px-3 py-1.5 text-[11px] font-semibold text-ink-950 hover:bg-ink-200"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Generate AI Brief
                        </button>
                      </div>
                    );
                  })()
                )}

                {mobileMode && response.records.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('evidence')}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-4 py-2.5 text-xs font-semibold text-ink-950 transition hover:bg-ink-200"
                  >
                    Browse All {response.records.length} Leads
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {combinedRabbitHoles.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                  <Compass className="h-3.5 w-3.5 text-ink-50" />
                  Suggested Rabbit Holes (Branch on Board)
                </h4>
                <div className="space-y-2">
                  {combinedRabbitHoles.map((hole, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        onBranchSearch(hole.query, hole.recommendedLens, {
                          parentStepId: activeStep.id,
                          spawnedFromNodeId:
                            selectedNode?.stepId === activeStep.id
                              ? selectedNode.id
                              : `inq:${activeStep.id}`,
                          spawnedFromLabel: hole.title,
                          trailLabel: hole.title,
                        })
                      }
                      className={`group w-full rounded-xl border border-ink-line p-3 text-left transition hover:border-ink-50/60 hover:bg-ink-850 ${cardSurfaceClass}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-ink-line bg-ink-950 px-2 py-0.5 font-mono text-[10px] uppercase text-ink-50/90">
                          {hole.recommendedLens}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-ink-600 group-hover:text-ink-50" />
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-ink-100 group-hover:text-ink-50">
                        {hole.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
                        {hole.reason}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {response.warnings.length > 0 && (
              <details className={`rounded-xl border border-ink-line px-3.5 py-2.5 text-xs text-ink-400 ${subtleCardSurfaceClass}`}>
                <summary className="cursor-pointer font-medium text-ink-400 hover:text-ink-200">
                  Connector diagnostics ({response.warnings.length})
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-ink-500">
                  {response.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        {/* TAB 2: ALL EVIDENCE & CHRONOLOGY */}
        {currentTab === 'evidence' && (
          <div className="space-y-4">
            <EvidenceList
              records={response.records}
              graph={response.graph}
              tierFilter={tierFilter}
              sourceFilter={sourceFilter}
              entityFilter={entityFilter}
              yearFilter={yearFilter}
              highlightedRecordIndex={highlightedRecordIndex}
              pinnedIds={pinnedIds}
              onChangeTierFilter={onChangeTierFilter}
              onChangeSourceFilter={onChangeSourceFilter}
              onSelectEntityFilter={onChangeEntityFilter}
              onClearEntityFilter={() => onChangeEntityFilter(null)}
              onClearYearFilter={() => onChangeYearFilter(null)}
              onSelectYearBucket={(bucket) => {
                onChangeYearFilter(bucket);
                onChangeEntityFilter(null);
              }}
              onPivotSearch={(q) =>
                onBranchSearch(q, activeStep.lens, {
                  parentStepId: activeStep.id,
                  spawnedFromLabel: q,
                })
              }
              onTogglePinRecord={onTogglePinRecord}
              isPlaced={(rec) => isLeadPlaced(activeStep.id, rec.id)}
              onTogglePlace={(rec) => onTogglePlaceLead(activeStep.id, rec)}
              onDragLead={(rec, e) => {
                e.dataTransfer.setData(
                  LEAD_DRAG_TYPE,
                  JSON.stringify({ stepId: activeStep.id, recordId: rec.id }),
                );
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onPlaceTopFromSource={(sid, count) => onPlaceTopFromSource(activeStep.id, sid, count)}
              recordIdFilter={recordIdFilter}
              onClearRecordIdFilter={onClearRecordIdFilter}
            />
          </div>
        )}

        {/* TAB 3: DEEP VAULT LAUNCHERS */}
        {currentTab === 'vaults' && (
          <div className="space-y-5">
            {showPeopleWebTip && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200/35 bg-ink-200/10 px-3.5 py-2.5 text-xs text-ink-100">
                <div className="flex items-center gap-2 min-w-0">
                  <UserSearch className="h-4 w-4 shrink-0 text-ink-200" />
                  <span>
                    Want LinkedIn &amp; portfolio pages directly on the board?
                  </span>
                </div>
                <button
                  type="button"
                  data-rail-trigger="true"
                  onClick={() => onOpenRailCategory('engines')}
                  className="shrink-0 rounded-md border border-ink-200/45 bg-ink-950/80 px-2.5 py-1 text-[11px] font-medium text-ink-200 hover:bg-ink-950"
                >
                  Configure Free Web Engine
                </button>
              </div>
            )}

            <p className="text-xs text-ink-400">
              Direct launchers pre-loaded with{' '}
              <span className="font-mono text-ink-50">
                {response.queryPlan.coreQuery}
              </span>{' '}
              for archives without open JSON APIs.
            </p>

            {(WORKSPACE_MODES[workspaceMode]?.vaultOrder ?? VAULT_GROUP_ORDER).map((cat) => {
              const groupLinks = response.deepLinks.filter(
                (l) => l.category === cat,
              );
              if (groupLinks.length === 0) return null;
              return (
                <div key={cat} className="space-y-2">
                  <h4 className="font-mono text-[10px] uppercase tracking-wider text-ink-400">
                    {VAULT_GROUP_LABELS[cat]}
                  </h4>
                  <div className="grid grid-cols-1 gap-2">
                    {groupLinks.map((link) => {
                      const safeHref = sanitizeExternalUrl(link.url);
                      if (!safeHref) return null;
                      return (
                      <a
                        key={link.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`group flex flex-col justify-between rounded-xl border border-ink-line p-3.5 transition hover:border-ink-50/55 hover:bg-ink-850 ${cardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-100 group-hover:text-ink-50">
                            {link.name}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 text-ink-500 group-hover:text-ink-50" />
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                          {link.description}
                        </p>
                      </a>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: SELECTED CARD INSPECTOR */}
        {currentTab === 'card' && selectedNode && (
          <div className="space-y-4">
            {selectedNode.type === 'source' && (
              <>
                <div>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                      selectedNode.tier
                        ? TIER_META[selectedNode.tier].badgeClass
                        : ''
                    }`}
                  >
                    {selectedNode.tier
                      ? TIER_META[selectedNode.tier].label
                      : 'Source'}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-ink-100">
                    {selectedNode.label} ({selectedSourceRecords.length})
                  </h3>
                  {selectedNode.podSources && selectedNode.podSources.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {selectedNode.podSources.map((src) => (
                        <button
                          key={src.sourceId}
                          type="button"
                          onClick={() => {
                            onChangeSourceFilter(src.sourceId);
                            onChangeTierFilter('all');
                            onChangeTab('evidence');
                          }}
                          title={`Filter Leads tab to ${src.sourceName}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-ink-line bg-ink-950 px-2.5 py-0.5 text-[11px] font-medium text-ink-200 transition hover:border-ink-50/50 hover:text-ink-50"
                        >
                          <span>{src.sourceName}</span>
                          <span className="font-mono text-[10px] text-ink-400">
                            {src.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selectedSourceAuthors.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                      Branch Channel / Author
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSourceAuthors.map((author) => (
                        <button
                          key={author}
                          type="button"
                          onClick={() =>
                            onBranchSearch(author, activeStep.lens, {
                              parentStepId: activeStep.id,
                              spawnedFromNodeId: selectedNode.id,
                              spawnedFromLabel: author,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-ink-50/40 bg-ink-50/10 px-2 py-0.5 text-[11px] text-ink-50 hover:bg-ink-50/20"
                        >
                          {author}
                          <Compass className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                      Retrieved Leads
                    </p>
                    {selectedNode.sourceId && unplacedSourceCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onPlaceTopFromSource(activeStep.id, selectedNode.sourceId!, 3)}
                        title="Put this source's best unplaced leads on the board"
                        className="inline-flex items-center gap-1 rounded border border-ink-line bg-ink-950 px-2 py-0.5 text-[10px] text-ink-300 hover:border-ink-50/50 hover:text-ink-50"
                      >
                        <Plus className="h-3 w-3" />
                        Place top {Math.min(3, unplacedSourceCount)}
                      </button>
                    )}
                  </div>
                  {selectedSourceRecords.map((rec) => {
                    const idx =
                      response.records.findIndex((r) => r.id === rec.id) + 1;
                    const cardId = resolveNodeId(`rec:${activeStep.id}:${rec.id}`);
                    const safeHref = sanitizeExternalUrl(rec.url) || '#';
                    const onBoard = isLeadPlaced(activeStep.id, rec.id);
                    const dragLead = (e: React.DragEvent) => {
                      e.dataTransfer.setData(
                        LEAD_DRAG_TYPE,
                        JSON.stringify({ stepId: activeStep.id, recordId: rec.id }),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    };
                    return (
                      <div
                        key={rec.id}
                        className={`rounded-xl border border-ink-line p-3 ${deepCardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-400">
                          <span className="flex min-w-0 items-center gap-1">
                            <span
                              draggable
                              onDragStart={dragLead}
                              title="Drag onto the board"
                              className="-ml-1 cursor-grab text-ink-500 hover:text-ink-200 active:cursor-grabbing"
                            >
                              <GripVertical className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate font-mono text-ink-50">
                              [{idx}]{' '}
                              {selectedNode.podSources
                                ? rec.sourceName
                                : rec.authors[0] || ''}
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onTogglePlaceLead(activeStep.id, rec)}
                              draggable
                              onDragStart={dragLead}
                              title={
                                onBoard
                                  ? 'Take this lead off the board'
                                  : 'Put this lead on the board, or drag it onto the canvas'
                              }
                              className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] ${
                                onBoard
                                  ? 'border-ink-50/60 bg-ink-50/20 text-ink-50'
                                  : 'border-ink-line hover:border-ink-50/50'
                              }`}
                            >
                              {onBoard ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                              {onBoard ? 'On board' : 'Place'}
                            </button>
                            {boardNodeIds.has(cardId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectCard(cardId);
                                  onLocateCard(cardId);
                                }}
                                className="rounded border border-ink-line px-1.5 py-0.5 text-[10px] hover:border-ink-50/50"
                              >
                                Locate
                              </button>
                            )}
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-ink-50 hover:underline"
                            >
                              Open <ArrowUpRight className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-start gap-1 text-xs font-semibold text-ink-100 hover:text-ink-50"
                        >
                          <span>{rec.title}</span>
                        </a>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {selectedNode.type === 'entity' && selectedNode.entity && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded border border-ink-50/40 bg-ink-50/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-50">
                      {selectedNode.entity.kind.replace('_', ' ')} ·{' '}
                      {selectedNode.entity.sourceCount} sources
                    </span>
                    <h3 className="mt-1.5 text-base font-semibold text-ink-100">
                      {selectedNode.entity.name}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTogglePinEntity(selectedNode.entity!)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                      pinnedIds.has(selectedNode.entity.id)
                        ? 'border-ink-50/60 bg-ink-50/20 text-ink-50'
                        : 'border-ink-line bg-ink-950 text-ink-300'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {pinnedIds.has(selectedNode.entity.id) ? 'Pinned' : 'Pin'}
                  </button>
                </div>

                {selectedNode.entity.inCaseFile && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-ink-300/40 bg-ink-300/10 px-2.5 py-1.5 text-xs text-ink-200">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-ink-300" />
                    <span>
                      Saved in Case File:{' '}
                      <strong>{selectedNode.entity.caseNames?.join(', ')}</strong>
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onBranchSearch(selectedNode.entity!.name, activeStep.lens, {
                        parentStepId: activeStep.id,
                        spawnedFromNodeId: selectedNode.id,
                        spawnedFromLabel: selectedNode.entity!.name,
                      })
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-ink-50 px-3 py-2 text-xs font-semibold text-ink-950 hover:bg-ink-200"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    Branch Entity on Board →
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onBranchSearch(
                        `${response.queryPlan.coreQuery} ${selectedNode.entity!.name}`,
                        activeStep.lens,
                        {
                          parentStepId: activeStep.id,
                          spawnedFromNodeId: selectedNode.id,
                          spawnedFromLabel: selectedNode.entity!.name,
                          trailLabel: `+ ${selectedNode.entity!.name}`,
                        },
                      )
                    }
                    className="inline-flex w-full items-center justify-center rounded-lg border border-ink-line bg-ink-950 px-3 py-1.5 text-xs text-ink-200 hover:border-ink-50/50"
                  >
                    Cross-Search Topic + Entity
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                    Connected Records ({selectedEntityRecords.length})
                  </p>
                  {selectedEntityRecords.map((rec) => {
                    const idx =
                      response.records.findIndex((r) => r.id === rec.id) + 1;
                    const safeHref = sanitizeExternalUrl(rec.url) || '#';
                    const reason = explainEntityLink(selectedNode.entity!, rec);
                    return (
                      <a
                        key={rec.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`group block rounded-lg border border-ink-line p-2.5 hover:border-ink-50/50 ${deepCardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-ink-400">
                          <span>
                            <span className="font-mono text-ink-50">[{idx}]</span>{' '}
                            {rec.sourceName}
                            <span className="ml-1.5 rounded border border-ink-line px-1 font-mono text-[10px] text-ink-300">
                              {shortReason(reason.via)}
                            </span>
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 group-hover:text-ink-50" />
                        </div>
                        <p className="mt-1 text-xs font-medium text-ink-200 group-hover:text-white">
                          {rec.title}
                        </p>
                        {reason.via !== 'title' && (
                          <LinkExcerpt
                            reason={reason}
                            className="mt-1 block text-[11px] leading-snug text-ink-400"
                            markClassName="rounded-sm bg-signal-dark/25 px-0.5 text-ink-50"
                          />
                        )}
                      </a>
                    );
                  })}
                </div>
              </>
            )}

            {selectedNode.type === 'record' && selectedNode.record && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-ink-50/40 bg-ink-50/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-50">
                      [{selectedNode.recordIndex}]
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                        TIER_META[selectedNode.record.tier].badgeClass
                      }`}
                    >
                      {selectedNode.record.sourceName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onCopyCitation(selectedNode.record!)}
                      className="rounded border border-ink-line bg-ink-950 p-1.5 text-ink-300 hover:border-ink-600"
                      title="Copy citation"
                    >
                      {copiedId === selectedNode.record.id ? (
                        <Check className="h-3.5 w-3.5 text-ink-200" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePinRecord(selectedNode.record!)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
                        pinnedIds.has(selectedNode.record.id)
                          ? 'border-ink-50/60 bg-ink-50/20 text-ink-50'
                          : 'border-ink-line bg-ink-950 text-ink-300'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      {pinnedIds.has(selectedNode.record.id) ? 'Pinned' : 'Pin'}
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-semibold leading-snug text-ink-100">
                  {selectedNode.record.title}
                </h3>

                {selectedNode.record.authors.length > 0 && (
                  <p className="text-xs text-ink-400">
                    By {selectedNode.record.authors.join(', ')}
                    {selectedNode.record.date
                      ? ` · ${selectedNode.record.date}`
                      : ''}
                  </p>
                )}

                <p className="text-xs leading-relaxed text-ink-300">
                  {selectedNode.record.snippet}
                </p>

                {sanitizeExternalUrl(selectedNode.record.url) && (
                  <div className="space-y-2">
                    <a
                      href={sanitizeExternalUrl(selectedNode.record.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-ink-50 px-3 py-2 text-xs font-semibold text-ink-950 hover:bg-ink-200"
                    >
                      Open Source
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <WaybackCheckButton
                      key={selectedNode.id}
                      url={selectedNode.record.url}
                    />
                  </div>
                )}

                {leadHints.length > 0 && (
                  <div className="space-y-1.5 border-t border-ink-line pt-3">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                      Might connect · your call
                    </p>
                    {leadHints.map((hint) => {
                      const linked = isHintLinked(hint);
                      return (
                        <div
                          key={`${hint.stepId}:${hint.record.id}`}
                          className="flex items-start justify-between gap-2 rounded border border-ink-line px-2 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-medium text-ink-200" title={hint.record.title}>
                              {hint.record.title}
                            </p>
                            <p className="truncate font-mono text-[10px] text-ink-400" title={hint.why}>
                              {hint.stepId !== activeStep.id ? `Hop ${hint.hopIndex + 1} · ` : ''}
                              {hint.record.sourceName} · {hint.why}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={linked}
                            onClick={() => onAcceptHint(hint)}
                            title={
                              linked
                                ? 'Already linked on the board'
                                : 'Draw a link (places the other lead if it is not out yet)'
                            }
                            className={`shrink-0 rounded border px-2 py-0.5 text-[11px] ${
                              linked
                                ? 'border-ink-50/40 bg-ink-50/10 text-ink-50'
                                : 'border-ink-line bg-ink-950 text-ink-300 hover:border-ink-50/50 hover:text-ink-50'
                            }`}
                          >
                            {linked ? 'Linked' : 'Link'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {connectedEntitiesForSelectedRecord.length > 0 && (
                  <div className="space-y-1.5 border-t border-ink-line pt-3">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                      Connected Bridge Threads
                    </p>
                    <div className="space-y-1.5">
                      {connectedEntitiesForSelectedRecord.map((ent) => {
                        const reason = explainEntityLink(ent, selectedNode.record!);
                        return (
                          <button
                            key={ent.id}
                            type="button"
                            onClick={() => {
                              const eid = resolveNodeId(`ent:${activeStep.id}:${ent.id}`);
                              if (boardNodeIds.has(eid)) {
                                onSelectCard(eid);
                                onLocateCard(eid);
                                return;
                              }
                              // Orbit has no name cards: list the leads that mention it.
                              onChangeSourceFilter('all');
                              onChangeEntityFilter(ent);
                              onChangeTab('evidence');
                            }}
                            className="block w-full rounded border border-ink-50/30 bg-ink-50/5 px-2 py-1 text-left hover:bg-ink-50/15"
                          >
                            <span className="flex items-center justify-between gap-2 text-[11px] text-ink-50">
                              {ent.name}
                              <span className="font-mono text-[10px] text-ink-400">
                                {shortReason(reason.via)} · {ent.sourceCount}s
                              </span>
                            </span>
                            {reason.via !== 'title' && (
                              <LinkExcerpt
                                reason={reason}
                                className="mt-0.5 block text-[11px] leading-snug text-ink-400"
                                markClassName="rounded-sm bg-signal-dark/25 px-0.5 text-ink-50"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
