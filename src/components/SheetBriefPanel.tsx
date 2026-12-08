'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  FolderOpen,
  HelpCircle,
  KeyRound,
  Scale,
  SearchCode,
  ShieldCheck,
  Sparkles,
  UserSearch,
} from 'lucide-react';
import type {
  BridgeEntity,
  FactCheckVerdict,
  SearchLens,
  SourceTier,
  TrailStep,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { detectOsintTarget } from '@/lib/osintDetect';
import { CitationText } from './CitationText';
import type { RailCategory } from './ControlRail';

type MicroUtility = 'query' | 'diag' | 'case' | 'tip' | null;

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

export interface SheetBriefPanelProps {
  activeStep: TrailStep;
  hasAiReady: boolean;
  hasWebEngineReady: boolean;
  isSynthesizing: boolean;
  onTriggerAiSynthesis?: () => void;
  onOpenUpgrade?: () => void;
  onOpenRailCategory: (cat: RailCategory) => void;
  onSelectCitation: (recordIndex: number) => void;
  onFilterFilesByTier: (tier: SourceTier) => void;
  onFilterFilesByEntity: (ent: BridgeEntity) => void;
  onOpenVaults: () => void;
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
}

/**
 * Decluttered Brief view: zero unsolicited banner stacks. Query Plan, Diagnostics,
 * Case Match, and OSINT tips tuck behind miniature circular utility icons until clicked.
 */
export function SheetBriefPanel({
  activeStep,
  hasAiReady,
  hasWebEngineReady,
  isSynthesizing,
  onTriggerAiSynthesis,
  onOpenUpgrade,
  onOpenRailCategory,
  onSelectCitation,
  onFilterFilesByTier,
  onFilterFilesByEntity,
  onOpenVaults,
  onBranchSearch,
}: SheetBriefPanelProps) {
  const [openUtil, setOpenUtil] = useState<MicroUtility>(null);
  const response = activeStep.response;

  const activeOsintTarget = useMemo(
    () => detectOsintTarget(activeStep.prompt, { lens: activeStep.lens }),
    [activeStep.prompt, activeStep.lens],
  );
  const hasPeopleTip = activeOsintTarget?.kind === 'person' && !hasWebEngineReady;
  const caseMatchEntities = useMemo(
    () => response.graph.entities.filter((e) => e.inCaseFile),
    [response.graph.entities],
  );
  const hasQueryStrategy =
    response.queryPlan.usedAi ||
    response.queryPlan.esotericQuery !== response.queryPlan.coreQuery ||
    response.queryPlan.primaryQuery !== response.queryPlan.coreQuery;

  const combinedRabbitHoles = useMemo(() => {
    if (response.synthesis?.rabbitHoles && response.synthesis.rabbitHoles.length > 0) {
      return response.synthesis.rabbitHoles;
    }
    return response.deterministicRabbitHoles;
  }, [response]);

  const aiWarn = response.warnings.find((w) => /byok ai synthesis|ai synthesis/i.test(w));

  const toggleUtil = (u: Exclude<MicroUtility, null>) =>
    setOpenUtil((cur) => (cur === u ? null : u));

  return (
    <div data-scrollable="true" className="h-full overflow-y-auto p-4">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Compact On-Demand Utility Icon Strip (Quiet by Default) */}
        {(hasQueryStrategy || response.warnings.length > 0 || caseMatchEntities.length > 0 || hasPeopleTip || response.precisionNote) && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {hasQueryStrategy && (
                <button
                  type="button"
                  onClick={() => toggleUtil('query')}
                  title="Inspect Query Strategy"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                    openUtil === 'query'
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-ink-800 bg-ink-950 text-ink-400 hover:border-ink-700 hover:text-ink-200'
                  }`}
                >
                  <SearchCode className="h-3 w-3" />
                  Query Plan
                </button>
              )}
              {response.warnings.length > 0 && (
                <button
                  type="button"
                  onClick={() => toggleUtil('diag')}
                  title="Connector diagnostics"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                    openUtil === 'diag'
                      ? 'border-warn-dark/60 bg-warn-dark/15 text-warn-dark'
                      : 'border-ink-800 bg-ink-950 text-ink-400 hover:border-ink-700 hover:text-ink-200'
                  }`}
                >
                  <Activity className="h-3 w-3" />
                  Diagnostics ({response.warnings.length})
                </button>
              )}
              {caseMatchEntities.length > 0 && (
                <button
                  type="button"
                  onClick={() => toggleUtil('case')}
                  title="Entities matching saved Case Files"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                    openUtil === 'case'
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-ink-800 bg-ink-950 text-ink-300 hover:border-ink-700'
                  }`}
                >
                  <FolderOpen className="h-3 w-3 text-accent" />
                  Case Match ({caseMatchEntities.length})
                </button>
              )}
              {hasPeopleTip && (
                <button
                  type="button"
                  onClick={() => toggleUtil('tip')}
                  title="People OSINT tip"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                    openUtil === 'tip'
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-ink-800 bg-ink-950 text-ink-400 hover:border-ink-700 hover:text-ink-200'
                  }`}
                >
                  <UserSearch className="h-3 w-3" />
                  People OSINT Tip
                </button>
              )}
              {response.precisionNote && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-800 bg-ink-950 px-2.5 py-1 text-[11px] text-ink-300">
                  <AlertTriangle className="h-3 w-3 shrink-0 text-warn-dark" />
                  {response.precisionNote}
                </span>
              )}
            </div>

            {openUtil === 'query' && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-800 bg-ink-950 p-2.5 font-mono text-[11px]">
                <span className="rounded border border-ink-700 bg-ink-900 px-2 py-0.5 text-ink-50">
                  Core: {response.queryPlan.coreQuery}
                </span>
                {response.queryPlan.esotericQuery !== response.queryPlan.coreQuery && (
                  <span className="rounded border border-ink-700 px-2 py-0.5 text-ink-300">
                    Deep: {response.queryPlan.esotericQuery}
                  </span>
                )}
                {response.queryPlan.primaryQuery !== response.queryPlan.coreQuery && (
                  <span className="rounded border border-ink-700 px-2 py-0.5 text-ink-300">
                    Primary: {response.queryPlan.primaryQuery}
                  </span>
                )}
              </div>
            )}

            {openUtil === 'diag' && (
              <ul className="list-disc space-y-1 rounded-xl border border-ink-800 bg-ink-950 py-2.5 pl-7 pr-3 text-[11px] text-ink-400">
                {response.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}

            {openUtil === 'case' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent/10 px-3 py-2 text-xs text-ink-100">
                <span>
                  Matches in Case File: <strong>{caseMatchEntities.map((e) => e.name).join(', ')}</strong>
                </span>
                <button
                  type="button"
                  data-rail-trigger="true"
                  onClick={() => onOpenRailCategory('cases')}
                  className="rounded-full border border-accent/40 bg-ink-950 px-2.5 py-0.5 text-[11px] font-medium text-accent hover:bg-ink-900"
                >
                  Open Case File
                </button>
              </div>
            )}

            {openUtil === 'tip' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-800 bg-ink-950 px-3 py-2 text-xs text-ink-300">
                <span>
                  Social profiles &amp; portfolios aren&apos;t in public registries — connect a Web Search API key or open Social Dork Vaults.
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    data-rail-trigger="true"
                    onClick={() => onOpenRailCategory('engines')}
                    className="rounded-full border border-ink-700 px-2.5 py-0.5 text-[11px] text-ink-200 hover:border-accent"
                  >
                    Web Engine
                  </button>
                  <button
                    type="button"
                    onClick={onOpenVaults}
                    className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/25"
                  >
                    Open Vaults
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main 2-Column Content */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Left 2 Columns: Detective Brief / Evidence Digest + Verdicts */}
          <div className="space-y-4 lg:col-span-2">
            {response.synthesis ? (
              <>
                <div className="rounded-2xl border border-ink-800 bg-ink-950/75 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800 pb-2.5">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-accent" />
                      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-200">
                        AI Detective Brief
                      </h3>
                    </div>
                    <span className="rounded-full border border-ink-800 bg-ink-900 px-2 py-0.5 font-mono text-[10px] text-ink-400">
                      {response.synthesis.modelUsed && response.synthesis.modelUsed !== 'Built-in AI'
                        ? response.synthesis.modelUsed
                        : 'AI'}
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-ink-200">
                    <CitationText
                      text={response.synthesis.brief}
                      records={response.records}
                      onSelectCitation={onSelectCitation}
                    />
                  </p>
                </div>

                {response.synthesis.factChecks.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-ink-400">
                      Provenance &amp; Verdicts
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {response.synthesis.factChecks.map((fc, idx) => {
                        const vMeta = VERDICT_META[fc.verdict];
                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-ink-800 bg-ink-950/70 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${vMeta.badgeClass}`}
                              >
                                {vMeta.icon}
                                {vMeta.label}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {fc.citationIndices.map((ci) => (
                                  <button
                                    key={ci}
                                    type="button"
                                    onClick={() => onSelectCitation(ci)}
                                    className="rounded border border-ink-700 bg-ink-900 px-1.5 py-0.5 font-mono text-[10px] text-ink-200 hover:border-accent hover:text-accent"
                                  >
                                    [{ci}]
                                  </button>
                                ))}
                              </div>
                            </div>
                            <p className="mt-2 text-xs font-semibold text-ink-100">{fc.claim}</p>
                            <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                              {fc.explanation}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {response.synthesis.hiddenConnections.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-ink-400">
                      Cross-Document Connections
                    </h4>
                    <div className="space-y-2">
                      {response.synthesis.hiddenConnections.map((hc, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-accent/25 bg-accent/[0.04] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink-50">{hc.label}</span>
                            <div className="flex gap-1">
                              {hc.citationIndices.map((ci) => (
                                <button
                                  key={ci}
                                  type="button"
                                  onClick={() => onSelectCitation(ci)}
                                  className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] text-accent hover:bg-accent/20"
                                >
                                  [{ci}]
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-300">{hc.insight}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-2xl border border-ink-800 bg-ink-950/75 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                    <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-200">
                      Evidence Digest
                    </h3>
                    {response.deterministicDigest && (
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${
                          response.deterministicDigest.corroborationScore === 'high'
                            ? 'border-ok-dark/40 bg-ok-dark/10 text-ok-dark'
                            : response.deterministicDigest.corroborationScore === 'moderate'
                              ? 'border-warn-dark/40 bg-warn-dark/10 text-warn-dark'
                              : 'border-ink-700 bg-ink-900 text-ink-400'
                        }`}
                      >
                        {response.deterministicDigest.corroborationScore === 'high'
                          ? 'High Corroboration'
                          : response.deterministicDigest.corroborationScore === 'moderate'
                            ? 'Moderate'
                            : 'Early Lead'}
                      </span>
                    )}
                  </div>

                  {/* Compact Inline AI Action (No Separate Upsell Banner) */}
                  <div className="flex items-center gap-1.5">
                    {isSynthesizing ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-accent animate-pulse">
                        <Sparkles className="h-3 w-3" />
                        Drafting AI Brief…
                      </span>
                    ) : hasAiReady && onTriggerAiSynthesis && response.records.length > 0 ? (
                      <button
                        type="button"
                        onClick={onTriggerAiSynthesis}
                        className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-ink-950 transition hover:brightness-110"
                      >
                        <Sparkles className="h-3 w-3" />
                        {aiWarn ? 'Retry AI Brief' : 'Generate AI Brief'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenUpgrade ? onOpenUpgrade() : onOpenRailCategory('engines')
                        }
                        title="Connect your own BYOK AI key for citation-grounded synthesis"
                        className="inline-flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-1 font-mono text-[10px] text-ink-300 transition hover:border-accent/60 hover:text-accent"
                      >
                        <KeyRound className="h-3 w-3" />
                        Connect AI Key
                      </button>
                    )}
                  </div>
                </div>

                {aiWarn && (
                  <p className="rounded-lg border border-danger-dark/40 bg-danger-dark/10 px-2.5 py-1.5 text-[11px] text-danger-dark">
                    {aiWarn}
                  </p>
                )}

                {response.deterministicDigest ? (
                  <>
                    <p className="text-sm font-semibold text-ink-50">
                      {response.deterministicDigest.headline}
                    </p>
                    <p className="text-xs leading-relaxed text-ink-300">
                      {response.deterministicDigest.summary}
                    </p>

                    {response.deterministicDigest.modeInsights.length > 0 && (
                      <div className="grid grid-cols-3 gap-2">
                        {response.deterministicDigest.modeInsights.map((ins) => (
                          <div
                            key={ins.label}
                            className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-2"
                          >
                            <p className="truncate font-mono text-[9.5px] uppercase tracking-wider text-ink-500">
                              {ins.label}
                            </p>
                            <p
                              className={`mt-0.5 truncate font-mono text-xs font-semibold ${
                                ins.tone === 'primary'
                                  ? 'text-tier-primary-dark'
                                  : ins.tone === 'amber'
                                    ? 'text-signal-dark'
                                    : ins.tone === 'violet'
                                      ? 'text-tier-archive-dark'
                                      : 'text-ink-100'
                              }`}
                            >
                              {ins.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {response.deterministicDigest.tierBreakdown.length > 0 && (
                      <div className="space-y-1.5 border-t border-ink-800 pt-3">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                          Source Tier Coverage
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {response.deterministicDigest.tierBreakdown.map((tb) => (
                            <button
                              key={tb.tier}
                              type="button"
                              onClick={() => onFilterFilesByTier(tb.tier)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium transition hover:opacity-90 ${TIER_META[tb.tier].badgeClass}`}
                            >
                              <span>{tb.label}</span>
                              <span className="font-mono opacity-80">{tb.count}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-ink-300">
                    Deterministic sweep: <strong>{response.records.length}</strong> leads ·{' '}
                    <strong>{response.graph.entities.length}</strong> cross-source bridges.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Cross-Source Bridges + Suggested Rabbit Holes */}
          <div className="space-y-4">
            {response.deterministicDigest && response.deterministicDigest.topBridges.length > 0 && (
              <div className="rounded-2xl border border-ink-800 bg-ink-950/75 p-4 space-y-2.5">
                <h4 className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-ink-400">
                  Cross-Source Bridges
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {response.deterministicDigest.topBridges.map((br) => {
                    const fullEnt = response.graph.entities.find((e) => e.id === br.id);
                    return (
                      <button
                        key={br.id}
                        type="button"
                        onClick={() => {
                          if (fullEnt) onFilterFilesByEntity(fullEnt);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-1 text-[11px] text-ink-100 transition hover:border-accent/60 hover:text-accent"
                      >
                        <span>{br.name}</span>
                        <span className="font-mono text-[10px] text-ink-400">
                          {br.sourceCount}s
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {combinedRabbitHoles.length > 0 && (
              <div className="rounded-2xl border border-ink-800 bg-ink-950/75 p-4 space-y-2.5">
                <h4 className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-ink-400">
                  <Compass className="h-3.5 w-3.5 text-accent" />
                  Suggested Rabbit Holes
                </h4>
                <div className="space-y-2">
                  {combinedRabbitHoles.map((hole, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        onBranchSearch(hole.query, hole.recommendedLens, {
                          parentStepId: activeStep.id,
                          spawnedFromNodeId: `inq:${activeStep.id}`,
                          spawnedFromLabel: hole.title,
                          trailLabel: hole.title,
                        })
                      }
                      className="group w-full rounded-xl border border-ink-800 bg-ink-900/70 p-2.5 text-left transition hover:border-accent/55 hover:bg-ink-850"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-ink-100 group-hover:text-accent">
                          {hole.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-500 group-hover:text-accent" />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-400">
                        {hole.reason}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
