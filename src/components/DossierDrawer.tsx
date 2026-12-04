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
  HelpCircle,
  Layers,
  Maximize2,
  Minimize2,
  PlayCircle,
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
import { TimelineBucket, TimelineStrip } from './TimelineStrip';
import { RailCategory } from './ControlRail';
import { WaybackCheckButton } from './WaybackCheckButton';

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
    badgeClass: 'border-tealrecord/40 bg-tealrecord/15 text-tealrecord',
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
  mixed: {
    label: 'Mixed / Disputed',
    badgeClass: 'border-amberlink/40 bg-amberlink/15 text-amber-200',
    icon: <Scale className="h-3.5 w-3.5" />,
  },
  lore_only: {
    label: 'Lore / Unverified',
    badgeClass: 'border-roselore/40 bg-roselore/15 text-rose-300',
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  },
  insufficient: {
    label: 'Insufficient',
    badgeClass: 'border-zinc-600 bg-zinc-800/70 text-zinc-300',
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
    return response.records.filter((r) => r.sourceId === selectedNode.sourceId);
  }, [selectedNode, response]);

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
    const cardId = `rec:${activeStep.id}:${rec.id}`;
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

  const cardSurfaceClass = mobileMode ? 'bg-slatecard' : 'bg-obsidian/70';
  const softCardSurfaceClass = mobileMode ? 'bg-slatecard' : 'bg-obsidian/65';
  const subtleCardSurfaceClass = mobileMode ? 'bg-slatecard' : 'bg-obsidian/60';
  const deepCardSurfaceClass = mobileMode ? 'bg-slatecard' : 'bg-obsidian/80';

  const containerClass = mobileMode
    ? `animate-fade-up pointer-events-auto fixed inset-x-0 bottom-16 ${mobileTopOffsetClass} z-20 flex flex-col overflow-hidden bg-obsidian text-zinc-100`
    : `animate-fade-up pointer-events-auto fixed bottom-3 right-3 top-16 z-30 flex flex-col overflow-hidden rounded-2xl border border-hairline/90 bg-slatecard/95 text-zinc-100 shadow-2xl backdrop-blur-xl transition-all duration-200 ${
        isExpandedSplit
          ? 'w-[50vw] min-w-[440px] max-w-[800px]'
          : 'w-[420px] max-w-[calc(100vw-68px)]'
      }`;

  return (
    <aside
      data-scrollable="true"
      aria-label="Investigation Dossier and Briefings"
      className={containerClass}
    >
      {/* Top Header */}
      {mobileMode ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline bg-slatecard px-3.5 py-2.5">
          <div className="min-w-0 flex items-center gap-2">
            {currentTab === 'card' && (
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 rounded-lg border border-hairline bg-obsidian px-2.5 py-1 text-xs font-medium text-zinc-100 hover:border-amberlink/50"
              >
                ← Board
              </button>
            )}
            <span className="truncate text-xs font-semibold text-zinc-100">
              {currentTabTitle}
            </span>
            <span className="truncate rounded border border-amberlink/40 bg-obsidian px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
              {activeStep.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {currentTab === 'card' && selectedNode && (
              <button
                type="button"
                onClick={() => onLocateCard(selectedNode.id)}
                className="rounded-lg border border-hairline bg-obsidian px-2.5 py-1 font-mono text-[11px] font-medium text-amberlink hover:border-amberlink/50"
              >
                Locate on Board
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
          <div className="min-w-0 flex items-center gap-2">
            <span className="shrink-0 rounded border border-amberlink/40 bg-amberlink/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
              {activeStep.label}
            </span>
            <span className="truncate font-mono text-[10px] text-zinc-500">
              {response.records.length} leads
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {currentTab === 'card' && selectedNode && (
              <button
                type="button"
                onClick={() => onLocateCard(selectedNode.id)}
                className="rounded-lg border border-hairline bg-obsidian px-2 py-1 font-mono text-[10px] text-zinc-300 hover:border-amberlink/50 hover:text-amber-200"
              >
                Locate
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpandSplit}
              title={isExpandedSplit ? 'Dock to standard width' : 'Expand to 50/50 split screen'}
              className="rounded-lg border border-hairline bg-obsidian p-1.5 text-zinc-400 hover:border-amberlink/50 hover:text-zinc-100"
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
              className="rounded-lg border border-hairline bg-obsidian p-1.5 text-zinc-400 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Desktop Sub-Tabs Navigation (mobile uses bottom 4-tab bar) */}
      {!mobileMode && (
        <div className="flex shrink-0 items-center gap-1 border-b border-hairline bg-obsidian/45 px-3 pt-1.5">
          <button
            type="button"
            onClick={() => onChangeTab('brief')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
              currentTab === 'brief'
                ? 'border-amberlink text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Brief
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('evidence')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
              currentTab === 'evidence'
                ? 'border-amberlink text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Evidence ({response.records.length})
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('vaults')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
              currentTab === 'vaults'
                ? 'border-amberlink text-amber-200'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Vault className="h-3.5 w-3.5" />
            Vaults ({response.deepLinks.length})
          </button>

          {hasCardInspector && (
            <button
              type="button"
              onClick={() => onChangeTab('card')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
                currentTab === 'card'
                  ? 'border-tealrecord text-tealrecord'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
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
              <div className={`rounded-xl border border-hairline px-3 py-2 text-xs ${softCardSurfaceClass}`}>
                <button
                  type="button"
                  onClick={() => setQueryPlanOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Query Strategy · <span className="text-amber-200">{response.queryPlan.coreQuery}</span>
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${
                      queryPlanOpen ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                {queryPlanOpen && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-hairline/70 pt-2">
                    <span className="rounded border border-hairline bg-slatecard px-2 py-0.5 font-mono text-[11px] text-amber-200">
                      {response.queryPlan.coreQuery}
                    </span>
                    {response.queryPlan.esotericQuery !==
                      response.queryPlan.coreQuery && (
                      <span className="rounded border border-violetarchive/35 bg-violetarchive/10 px-2 py-0.5 font-mono text-[11px] text-violet-200">
                        Esoteric: {response.queryPlan.esotericQuery}
                      </span>
                    )}
                    {response.queryPlan.primaryQuery !==
                      response.queryPlan.coreQuery && (
                      <span className="rounded border border-tealrecord/35 bg-tealrecord/10 px-2 py-0.5 font-mono text-[11px] text-tealrecord">
                        Primary: {response.queryPlan.primaryQuery}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {response.precisionNote && (
              <div className="flex items-center gap-2 rounded-xl border border-amberlink/35 bg-amberlink/10 px-3.5 py-2.5 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amberlink" />
                <span>{response.precisionNote}</span>
              </div>
            )}

            {showPeopleWebTip && (
              <div className="rounded-xl border border-tealrecord/35 bg-tealrecord/10 p-3.5 text-xs text-teal-100">
                <div className="flex items-start gap-2.5">
                  <UserSearch className="mt-0.5 h-4 w-4 shrink-0 text-tealrecord" />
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
                        className="rounded-md border border-tealrecord/50 bg-obsidian px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-slatecard"
                      >
                        Configure Free Web Engine
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTab('vaults')}
                        className="rounded-md border border-amberlink/40 bg-amberlink/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amberlink/25"
                      >
                        Open Social Dork Vaults
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {caseMatchEntities.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violetarchive/40 bg-violetarchive/10 px-3.5 py-2.5 text-xs text-violet-100">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="h-4 w-4 shrink-0 text-violetarchive" />
                  <span className="truncate">
                    <strong>Case Match:</strong>{' '}
                    {caseMatchEntities.map((e) => e.name).join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  data-rail-trigger="true"
                  onClick={() => onOpenRailCategory('cases')}
                  className="shrink-0 rounded-md border border-violetarchive/40 bg-obsidian px-2 py-1 text-[11px] font-medium hover:bg-slatecard"
                >
                  Open Case File
                </button>
              </div>
            )}

            {response.synthesis ? (
              <div className="space-y-4">
                <div className={`rounded-xl border border-hairline p-4 ${cardSurfaceClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline/70 pb-2.5">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amberlink" />
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
                        Detective Brief
                      </h3>
                    </div>
                    <span className="rounded-md border border-hairline bg-obsidian px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                      {response.synthesis.modelUsed &&
                      response.synthesis.modelUsed !== 'Built-in AI'
                        ? response.synthesis.modelUsed
                        : 'AI'}
                    </span>
                  </div>

                  <p className="mt-3 text-[13px] sm:text-sm leading-relaxed text-zinc-200 whitespace-pre-line">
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
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amberlink px-4 py-2.5 text-xs font-semibold text-obsidian transition hover:bg-amber-400"
                  >
                    Browse All {response.records.length} Leads
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}

                {response.synthesis.factChecks.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Provenance &amp; Fact-Check Verdicts
                    </h4>
                    <div className="space-y-2">
                      {response.synthesis.factChecks.map((fc, idx) => {
                        const vMeta = VERDICT_META[fc.verdict];
                        return (
                          <div
                            key={idx}
                            className={`rounded-xl border border-hairline p-3.5 ${softCardSurfaceClass}`}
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
                                    className="rounded border border-amberlink/40 bg-amberlink/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amberlink/25"
                                  >
                                    [{ci}]
                                  </button>
                                ))}
                              </div>
                            </div>
                            <p className="mt-2 text-xs font-semibold text-zinc-100">
                              {fc.claim}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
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
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Highlighted Cross-Document Links
                    </h4>
                    <div className="space-y-2">
                      {response.synthesis.hiddenConnections.map((hc, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-amberlink/25 bg-amberlink/[0.04] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-amber-200">
                              {hc.label}
                            </span>
                            <div className="flex gap-1">
                              {hc.citationIndices.map((ci) => (
                                <button
                                  key={ci}
                                  type="button"
                                  onClick={() => handleCitationSelect(ci)}
                                  className="rounded border border-amberlink/40 bg-amberlink/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amberlink/30"
                                >
                                  [{ci}]
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-300">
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
                    className={`rounded-xl border border-amberlink/45 p-3.5 text-xs ${
                      mobileMode ? 'bg-slatecard text-zinc-100' : 'bg-amberlink/10 text-amber-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-amber-200">
                      <Sparkles className="h-4 w-4 shrink-0 animate-pulse text-amberlink" />
                      <span>Drafting Grounded BYOK Detective Brief…</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                      Board leads, bridge entities, and Evidence Digest are ready while your AI key synthesizes.
                    </p>
                  </div>
                )}

                {response.deterministicDigest ? (
                  <div className={`space-y-3.5 rounded-xl border border-hairline p-4 ${cardSurfaceClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline/70 pb-2.5">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-tealrecord" />
                        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
                          Evidence Digest
                        </h3>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase ${
                          response.deterministicDigest.corroborationScore === 'high'
                            ? 'border-tealrecord/40 bg-tealrecord/15 text-tealrecord'
                            : response.deterministicDigest.corroborationScore === 'moderate'
                              ? 'border-amberlink/40 bg-amberlink/10 text-amber-200'
                              : 'border-hairline bg-obsidian text-zinc-400'
                        }`}
                      >
                        {response.deterministicDigest.corroborationScore === 'high'
                          ? 'High Corroboration'
                          : response.deterministicDigest.corroborationScore === 'moderate'
                            ? 'Moderate Corroboration'
                            : 'Early Lead'}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-zinc-100">
                      {response.deterministicDigest.headline}
                    </p>
                    <p className="text-xs leading-relaxed text-zinc-300">
                      {response.deterministicDigest.summary}
                    </p>

                    {response.deterministicDigest.modeInsights.length > 0 && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {response.deterministicDigest.modeInsights.map((ins) => (
                          <div
                            key={ins.label}
                            className="rounded-lg border border-hairline bg-obsidian px-2.5 py-2"
                          >
                            <p className="truncate font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                              {ins.label}
                            </p>
                            <p
                              className={`mt-0.5 truncate font-mono text-[11px] font-semibold ${
                                ins.tone === 'primary'
                                  ? 'text-tealrecord'
                                  : ins.tone === 'amber'
                                    ? 'text-amber-200'
                                    : ins.tone === 'violet'
                                      ? 'text-violet-300'
                                      : 'text-zinc-200'
                              }`}
                            >
                              {ins.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {response.deterministicDigest.tierBreakdown.length > 0 && (
                      <div className="space-y-1.5 border-t border-hairline/70 pt-2.5">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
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
                      <div className="space-y-1.5 border-t border-hairline/70 pt-2.5">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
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
                                className="inline-flex items-center gap-1 rounded-md border border-amberlink/35 bg-obsidian px-2 py-0.5 text-[11px] text-amber-200 hover:border-amberlink"
                              >
                                <span>{br.name}</span>
                                <span className="font-mono text-[10px] text-amberlink">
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
                  <div className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-hairline px-3.5 py-3 text-xs ${cardSurfaceClass}`}>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-tealrecord" />
                      <span>
                        Deterministic sweep: <strong>{response.records.length}</strong>{' '}
                        leads · <strong>{response.graph.entities.length}</strong> bridges
                      </span>
                    </div>
                  </div>
                )}

                {!hasAiReady ? (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tealrecord/35 p-3 text-xs ${cardSurfaceClass}`}
                  >
                    <div className="space-y-0.5">
                      <span className="font-medium text-zinc-200">
                        Want LLM Briefs &amp; Fact-Checks? (Free BYOK)
                      </span>
                      <p className="text-[11px] text-zinc-400">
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
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amberlink px-2.5 py-1.5 text-[11px] font-semibold text-obsidian hover:bg-amber-400"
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
                        className={`rounded-xl border border-roselore/45 p-3.5 text-xs ${
                          mobileMode
                            ? 'bg-slatecard text-rose-100'
                            : 'bg-roselore/10 text-rose-100'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="font-semibold text-rose-200">
                              AI Detective Brief Failed
                            </p>
                            <p className="text-[11px] leading-relaxed text-rose-200/85">
                              {aiWarn}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={onTriggerAiSynthesis}
                            className="shrink-0 rounded-lg bg-amberlink px-2.5 py-1 text-[11px] font-semibold text-obsidian hover:bg-amber-400"
                          >
                            Retry AI Brief
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amberlink/40 p-3 text-xs ${cardSurfaceClass}`}
                      >
                        <span className="text-zinc-300">
                          Ready to draft a grounded AI Detective Brief from these{' '}
                          <strong>{Math.min(response.records.length, 12)}</strong> top leads.
                        </span>
                        <button
                          type="button"
                          onClick={onTriggerAiSynthesis}
                          className="inline-flex items-center gap-1 rounded-lg bg-amberlink px-3 py-1.5 text-[11px] font-semibold text-obsidian hover:bg-amber-400"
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
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amberlink px-4 py-2.5 text-xs font-semibold text-obsidian transition hover:bg-amber-400"
                  >
                    Browse All {response.records.length} Leads
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {combinedRabbitHoles.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Compass className="h-3.5 w-3.5 text-amberlink" />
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
                      className={`group w-full rounded-xl border border-hairline p-3 text-left transition hover:border-amberlink/60 hover:bg-slateelevated ${cardSurfaceClass}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-hairline bg-obsidian px-2 py-0.5 font-mono text-[10px] uppercase text-amber-200/90">
                          {hole.recommendedLens}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-zinc-600 group-hover:text-amberlink" />
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-zinc-100 group-hover:text-amber-200">
                        {hole.title}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {hole.reason}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {response.warnings.length > 0 && (
              <details className={`rounded-xl border border-hairline px-3.5 py-2.5 text-xs text-zinc-400 ${subtleCardSurfaceClass}`}>
                <summary className="cursor-pointer font-medium text-zinc-400 hover:text-zinc-200">
                  Connector diagnostics ({response.warnings.length})
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-zinc-500">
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
            <TimelineStrip
              records={response.records}
              onSelectBucket={(bucket) => {
                onChangeYearFilter(bucket);
                onChangeTierFilter('all');
                onChangeSourceFilter('all');
                onChangeEntityFilter(null);
              }}
            />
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
              onPivotSearch={(q) =>
                onBranchSearch(q, activeStep.lens, {
                  parentStepId: activeStep.id,
                  spawnedFromLabel: q,
                })
              }
              onTogglePinRecord={onTogglePinRecord}
            />
          </div>
        )}

        {/* TAB 3: DEEP VAULT LAUNCHERS */}
        {currentTab === 'vaults' && (
          <div className="space-y-5">
            {showPeopleWebTip && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tealrecord/35 bg-tealrecord/10 px-3.5 py-2.5 text-xs text-teal-100">
                <div className="flex items-center gap-2 min-w-0">
                  <UserSearch className="h-4 w-4 shrink-0 text-tealrecord" />
                  <span>
                    Want LinkedIn &amp; portfolio pages directly on the board?
                  </span>
                </div>
                <button
                  type="button"
                  data-rail-trigger="true"
                  onClick={() => onOpenRailCategory('engines')}
                  className="shrink-0 rounded-md border border-tealrecord/45 bg-obsidian/80 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-obsidian"
                >
                  Configure Free Web Engine
                </button>
              </div>
            )}

            <p className="text-xs text-zinc-400">
              Direct launchers pre-loaded with{' '}
              <span className="font-mono text-amber-200">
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
                  <h4 className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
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
                        className={`group flex flex-col justify-between rounded-xl border border-hairline p-3.5 transition hover:border-amberlink/55 hover:bg-slateelevated ${cardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-100 group-hover:text-amber-200">
                            {link.name}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 text-zinc-500 group-hover:text-amberlink" />
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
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
                  <h3 className="mt-2 text-base font-semibold text-zinc-100">
                    {selectedNode.label} ({selectedSourceRecords.length})
                  </h3>
                </div>

                {selectedSourceAuthors.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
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
                          className="inline-flex items-center gap-1 rounded border border-amberlink/40 bg-amberlink/10 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amberlink/20"
                        >
                          {author}
                          <Compass className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Retrieved Leads
                  </p>
                  {selectedSourceRecords.map((rec) => {
                    const idx =
                      response.records.findIndex((r) => r.id === rec.id) + 1;
                    const cardId = `rec:${activeStep.id}:${rec.id}`;
                    const safeHref = sanitizeExternalUrl(rec.url) || '#';
                    return (
                      <div
                        key={rec.id}
                        className={`rounded-xl border border-hairline p-3 ${deepCardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span className="font-mono text-amberlink">
                            [{idx}] {rec.authors[0] || ''}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {boardNodeIds.has(cardId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectCard(cardId);
                                  onLocateCard(cardId);
                                }}
                                className="rounded border border-hairline px-1.5 py-0.5 text-[10px] hover:border-amberlink/50"
                              >
                                Locate
                              </button>
                            )}
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-amberlink hover:underline"
                            >
                              Open <ArrowUpRight className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-start gap-1 text-xs font-semibold text-zinc-100 hover:text-amber-200"
                        >
                          {rec.sourceId === 'youtube' && (
                            <PlayCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amberlink" />
                          )}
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
                    <span className="rounded border border-amberlink/40 bg-amberlink/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-amberlink">
                      {selectedNode.entity.kind.replace('_', ' ')} ·{' '}
                      {selectedNode.entity.sourceCount} sources
                    </span>
                    <h3 className="mt-1.5 text-base font-semibold text-zinc-100">
                      {selectedNode.entity.name}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTogglePinEntity(selectedNode.entity!)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                      pinnedIds.has(selectedNode.entity.id)
                        ? 'border-amberlink/60 bg-amberlink/20 text-amber-200'
                        : 'border-hairline bg-obsidian text-zinc-300'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {pinnedIds.has(selectedNode.entity.id) ? 'Pinned' : 'Pin'}
                  </button>
                </div>

                {selectedNode.entity.inCaseFile && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-violetarchive/40 bg-violetarchive/10 px-2.5 py-1.5 text-xs text-violet-200">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-violetarchive" />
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
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amberlink px-3 py-2 text-xs font-semibold text-obsidian hover:bg-amber-400"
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
                    className="inline-flex w-full items-center justify-center rounded-lg border border-hairline bg-obsidian px-3 py-1.5 text-xs text-zinc-200 hover:border-amberlink/50"
                  >
                    Cross-Search Topic + Entity
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Connected Records ({selectedEntityRecords.length})
                  </p>
                  {selectedEntityRecords.map((rec) => {
                    const idx =
                      response.records.findIndex((r) => r.id === rec.id) + 1;
                    const safeHref = sanitizeExternalUrl(rec.url) || '#';
                    return (
                      <a
                        key={rec.id}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`group block rounded-lg border border-hairline p-2.5 hover:border-amberlink/50 ${deepCardSurfaceClass}`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>
                            <span className="font-mono text-amberlink">[{idx}]</span>{' '}
                            {rec.sourceName}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 group-hover:text-amberlink" />
                        </div>
                        <p className="mt-1 text-xs font-medium text-zinc-200 group-hover:text-white">
                          {rec.title}
                        </p>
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
                    <span className="rounded border border-amberlink/40 bg-amberlink/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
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
                      className="rounded border border-hairline bg-obsidian p-1.5 text-zinc-300 hover:border-zinc-600"
                      title="Copy citation"
                    >
                      {copiedId === selectedNode.record.id ? (
                        <Check className="h-3.5 w-3.5 text-tealrecord" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePinRecord(selectedNode.record!)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
                        pinnedIds.has(selectedNode.record.id)
                          ? 'border-amberlink/60 bg-amberlink/20 text-amber-200'
                          : 'border-hairline bg-obsidian text-zinc-300'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      {pinnedIds.has(selectedNode.record.id) ? 'Pinned' : 'Pin'}
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-semibold leading-snug text-zinc-100">
                  {selectedNode.record.title}
                </h3>

                {selectedNode.record.authors.length > 0 && (
                  <p className="text-xs text-zinc-400">
                    By {selectedNode.record.authors.join(', ')}
                    {selectedNode.record.date
                      ? ` · ${selectedNode.record.date}`
                      : ''}
                  </p>
                )}

                <p className="text-xs leading-relaxed text-zinc-300">
                  {selectedNode.record.snippet}
                </p>

                {sanitizeExternalUrl(selectedNode.record.url) && (
                  <div className="space-y-2">
                    <a
                      href={sanitizeExternalUrl(selectedNode.record.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amberlink px-3 py-2 text-xs font-semibold text-obsidian hover:bg-amber-400"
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

                {connectedEntitiesForSelectedRecord.length > 0 && (
                  <div className="space-y-1.5 border-t border-hairline pt-3">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                      Connected Bridge Threads
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {connectedEntitiesForSelectedRecord.map((ent) => (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() => {
                            const eid = `ent:${activeStep.id}:${ent.id}`;
                            onSelectCard(eid);
                            onLocateCard(eid);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-amberlink/40 bg-amberlink/10 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amberlink/20"
                        >
                          {ent.name}
                          <span className="font-mono text-[10px] text-amberlink">
                            {ent.sourceCount}s
                          </span>
                        </button>
                      ))}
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
