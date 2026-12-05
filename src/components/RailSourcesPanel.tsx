'use client';

import React, { useMemo } from 'react';
import { Check, Compass, Loader2, RefreshCw, Zap } from 'lucide-react';
import {
  AppSettings,
  ExecutionOrigin,
  InvestigationResponse,
  SearchLens,
  SourceId,
  SourceStatus,
  SourceTier,
  SweepSpeedMode,
} from '@/types/search';
import { ALL_SOURCES, sourceRunsInLens, TIER_META } from '@/lib/sourcesMeta';
import { WORKSPACE_MODES, WORKSPACE_MODE_ORDER } from '@/lib/modes';
import { RailSection } from './RailSection';
import {
  currentOrigin,
  HealthState,
  healthOf,
  HealthStore,
  SourceHealth,
} from '@/lib/sourceHealth';

export const TIER_ORDER: SourceTier[] = [
  'primary',
  'community',
  'archive',
  'scholarship',
  'open_web',
];

// Short count on the card; the full list stays one hover away (title).
function modeSourceSummary(lens: SearchLens): { count: number; full: string } {
  const names = ALL_SOURCES.filter((m) => sourceRunsInLens(m, lens, null)).map(
    (m) => m.name,
  );
  return {
    count: names.length,
    full: `${names.length} sources: ${names.join(', ')} · domain & @handle tools join when detected`,
  };
}

const ORIGIN_LABEL: Record<ExecutionOrigin, string> = {
  browser: 'Browser',
  server: 'Server',
};

const HEALTH_DOT: Record<HealthState, string> = {
  reliable: 'bg-ok-dark',
  unstable: 'bg-warn-dark',
  failing: 'bg-danger-dark',
  untested: 'bg-ink-600',
};

function healthTitle(h: SourceHealth, origin: ExecutionOrigin): string {
  const via = ORIGIN_LABEL[origin].toLowerCase();
  if (h.state === 'untested') return `Runs on: ${via}. Not checked yet.`;
  const mins = h.lastRunAt ? Math.round((Date.now() - h.lastRunAt) / 60_000) : 0;
  return [
    `Runs on: ${via}. Answered ${h.answered} of the last ${h.runs} runs.`,
    h.medianMs !== undefined ? `Typical answer: ${h.medianMs} ms.` : '',
    h.timeouts ? `Timed out ${h.timeouts}×.` : '',
    `Last run ${mins < 1 ? 'just now' : `${mins} min ago`}.`,
    h.lastError ? `Last problem: ${h.lastError}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

interface RailSourcesPanelProps {
  lens: SearchLens;
  onSelectLens: (lens: SearchLens) => void;
  sourceStatuses: SourceStatus[];
  healthStore: HealthStore;
  testingConnectors: boolean;
  onTestConnectors: () => void;
  sweepTiming?: InvestigationResponse['timing'];
  filteredOutCount?: number;
  activeSourceFilter: SourceId | 'all';
  onFilterBySource: (sourceId: SourceId) => void;
  settings: AppSettings;
  draft: AppSettings;
  setDraft: React.Dispatch<React.SetStateAction<AppSettings>>;
  onSaveSettings: (next: AppSettings) => void;
}

export function RailSourcesPanel({
  lens,
  onSelectLens,
  sourceStatuses,
  healthStore,
  testingConnectors,
  onTestConnectors,
  sweepTiming,
  filteredOutCount,
  activeSourceFilter,
  onFilterBySource,
  settings,
  draft,
  setDraft,
  onSaveSettings,
}: RailSourcesPanelProps) {
  const handleToggleSourceImmediate = (id: SourceId) => {
    const next: AppSettings = {
      ...settings,
      ...draft,
      enabledSources: {
        ...settings.enabledSources,
        [id]: !settings.enabledSources[id],
      },
    };
    setDraft(next);
    onSaveSettings(next);
  };

  const handleToggleAllTier = (tier: SourceTier, enable: boolean) => {
    const updatedSources = { ...settings.enabledSources };
    for (const s of ALL_SOURCES) {
      if (s.tier === tier) updatedSources[s.id] = enable;
    }
    const next: AppSettings = {
      ...settings,
      ...draft,
      enabledSources: updatedSources,
    };
    setDraft(next);
    onSaveSettings(next);
  };

  const enabledSourceCount = Object.values(settings.enabledSources).filter(Boolean).length;

  // Where each connector runs on the next search, and how it has been answering there.
  // ControlRail re-renders with every workspace change; rebuild rows only when their inputs change.
  const connectorRows = useMemo(
    () =>
      ALL_SOURCES.map((src) => {
        const origin = currentOrigin(src.id, settings);
        return {
          id: src.id,
          name: src.name,
          origin,
          health: healthOf(healthStore, src.id, origin),
        };
      }),
    [settings, healthStore],
  );
  const rowById = new Map(connectorRows.map((r) => [r.id, r]));
  const clientRows = connectorRows.filter(
    (r) =>
      settings.enabledSources[r.id] && r.origin !== 'server',
  );
  const fetchVerdict = (() => {
    const who = 'Browser fetch';
    if (clientRows.length === 0) {
      return {
        tone: 'text-ink-400',
        text: 'Browser fetch is off: every source runs on the server.',
      };
    }
    const total = clientRows.length;
    const reliable = clientRows.filter((r) => r.health.state === 'reliable');
    const untested = clientRows.filter((r) => r.health.state === 'untested');
    const failing = clientRows.filter((r) => r.health.state === 'failing');
    const shaky = clientRows.filter((r) => r.health.state === 'unstable');
    if (untested.length === total) {
      return {
        tone: 'text-ink-400',
        text: `${who}: ${total} sources, not checked yet. Run a search or press Test now.`,
      };
    }
    if (failing.length === 0 && shaky.length === 0) {
      return {
        tone: 'text-ink-200',
        text:
          untested.length === 0
            ? `${who} is reliable: all ${total} sources are answering.`
            : `${who} looks reliable: ${reliable.length} of ${total} answering, ${untested.length} not checked yet.`,
      };
    }
    const names = (rows: typeof clientRows) => rows.map((r) => r.name).join(', ');
    return {
      tone: failing.length > 0 ? 'text-danger-dark' : 'text-warn-dark',
      text: [
        `${who}: ${reliable.length} of ${total} reliable.`,
        failing.length ? `Failing: ${names(failing)}.` : '',
        shaky.length ? `Unstable: ${names(shaky)}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  })();

  return (
    <div className="space-y-3">
      {/* Modes (each mode maps to one lens) */}
      <RailSection
        title="Mode"
        summary={WORKSPACE_MODES[WORKSPACE_MODE_ORDER.find((m) => WORKSPACE_MODES[m].defaultLens === lens) ?? WORKSPACE_MODE_ORDER[0]].shortLabel}
        defaultOpen
      >
        <div className="grid grid-cols-2 gap-1.5">
          {WORKSPACE_MODE_ORDER.map((mid) => {
            const opt = WORKSPACE_MODES[mid];
            const active = lens === opt.defaultLens;
            const summary = modeSourceSummary(opt.defaultLens);
            return (
              <button
                key={mid}
                type="button"
                onClick={() => onSelectLens(opt.defaultLens)}
                title={`${opt.tagline}\n${summary.full}`}
                className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left transition ${
                  active
                    ? 'border-ink-50/60 bg-ink-50/10 text-ink-50'
                    : 'border-ink-line bg-ink-950 md:bg-ink-950/60 text-ink-300 hover:border-ink-700 hover:text-ink-100'
                }`}
              >
                <span className="truncate text-xs font-semibold">{opt.shortLabel}</span>
                <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-500">
                  {summary.count}
                  {active && <Check className="h-3 w-3 text-ink-50" />}
                </span>
              </button>
            );
          })}
        </div>
      </RailSection>

      {/* Sweep: speed, browser fetch */}
      <RailSection
        title="Sweep"
        summary={[
          (settings.sweepSpeed ?? 'fast') === 'fast' ? 'Fast' : 'Thorough',
          settings.clientDirectFetch !== false ? 'Browser' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-ink-line bg-ink-950 p-1">
          {(
            [
              {
                id: 'fast' as SweepSpeedMode,
                label: 'Fast (≤5.5s)',
                icon: Zap,
              },
              {
                id: 'thorough' as SweepSpeedMode,
                label: 'Thorough (≤9s)',
                icon: Compass,
              },
            ] as const
          ).map((opt) => {
            const active = (settings.sweepSpeed ?? 'fast') === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  const next: AppSettings = {
                    ...settings,
                    sweepSpeed: opt.id,
                  };
                  setDraft((prev) => ({ ...prev, sweepSpeed: opt.id }));
                  onSaveSettings(next);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-accent/10 text-ink-50 border border-accent/50'
                    : 'text-ink-400 hover:text-ink-200 border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>


        <label
          title="Fetches 13 CORS-open public archives directly from your browser to keep the server fast and avoid shared rate limits."
          className="mt-2 flex cursor-pointer items-center justify-between gap-2.5 rounded-lg border border-ink-line bg-ink-950 px-2.5 py-1.5 text-xs"
        >
          <span className="font-medium text-ink-200">Browser fetch</span>
          <input
            type="checkbox"
            checked={settings.clientDirectFetch !== false}
            onChange={(e) => {
              const checked = e.target.checked;
              const next: AppSettings = {
                ...settings,
                clientDirectFetch: checked,
              };
              setDraft((prev) => ({
                ...prev,
                clientDirectFetch: checked,
              }));
              onSaveSettings(next);
            }}
            className="h-3.5 w-3.5 shrink-0 accent-accent"
          />
        </label>
      </RailSection>

      {/* Last sweep, grouped by tier */}
      {sourceStatuses.length > 0 && (
        <RailSection
          title="Last sweep"
          summary={[
            sweepTiming
              ? sweepTiming.totalMs >= 1000
                ? `${(sweepTiming.totalMs / 1000).toFixed(1)}s`
                : `${sweepTiming.totalMs}ms`
              : null,
            `${sourceStatuses.reduce((n, s) => n + s.count, 0)} hits`,
            sourceStatuses.some((s) => s.status === 'error')
              ? `${sourceStatuses.filter((s) => s.status === 'error').length} failed`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          {((sweepTiming?.cacheHits ?? 0) > 0 ||
            (typeof filteredOutCount === 'number' && filteredOutCount > 0)) && (
            <p className="mb-1.5 font-mono text-[10px] text-ink-500">
              {[
                sweepTiming && sweepTiming.cacheHits > 0 ? `${sweepTiming.cacheHits} cached` : null,
                filteredOutCount ? `${filteredOutCount} off-topic` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <div className="space-y-0.5">
            {TIER_ORDER.map((tier) => {
              const rows = sourceStatuses.filter((s) => s.tier === tier);
              if (rows.length === 0) return null;
              const meta = TIER_META[tier];
              const hits = rows.reduce((n, s) => n + s.count, 0);
              const answered = rows.filter((s) => s.status === 'ok').length;
              const errored = rows.some((s) => s.status === 'error');
              return (
                <RailSection
                  key={tier}
                  nested
                  title={
                    <span className={`flex items-center gap-1.5 ${meta.colorClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${errored ? 'bg-danger-dark' : meta.dotClass}`} />
                      {meta.label}
                    </span>
                  }
                  summary={`${hits} hits · ${answered}/${rows.length}`}
                >
                  <div className="space-y-0.5">
                    {rows.map((s) => {
                      const dot =
                        s.status === 'ok'
                          ? 'bg-ink-200'
                          : s.status === 'error'
                            ? 'bg-danger-dark'
                            : s.status === 'skipped'
                              ? 'bg-ink-600'
                              : 'bg-ink-500';
                      const isFilteredHere = activeSourceFilter === s.sourceId;
                      return (
                        <button
                          key={s.sourceId}
                          type="button"
                          disabled={s.count === 0}
                          onClick={() => {
                            if (s.count > 0) onFilterBySource(s.sourceId);
                          }}
                          title={`${s.message || `${s.sourceName}: ${s.status}`} · ${s.durationMs}ms`}
                          className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11px] transition ${
                            isFilteredHere
                              ? 'bg-ink-50/10 text-ink-50'
                              : s.count > 0
                                ? 'text-ink-200 hover:bg-ink-950'
                                : 'cursor-default text-ink-500'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
                            <span className="truncate">{s.sourceName}</span>
                          </span>
                          <span className={`shrink-0 font-mono text-[10px] ${s.count > 0 ? 'text-ink-200' : 'text-ink-600'}`}>
                            {s.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </RailSection>
              );
            })}
          </div>
        </RailSection>
      )}

      {/* Source connectors, grouped by tier */}
      <RailSection
        title="Connectors"
        summary={`${enabledSourceCount}/${ALL_SOURCES.length} on`}
        actions={
          clientRows.length > 0 && (
            <button
              type="button"
              onClick={onTestConnectors}
              disabled={testingConnectors}
              className="flex items-center gap-1 font-mono text-[10px] text-ink-500 hover:text-ink-200 disabled:opacity-60"
            >
              {testingConnectors ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              {testingConnectors ? 'Testing…' : 'Test'}
            </button>
          )
        }
      >
        <p className={`mb-1.5 rounded-lg border border-ink-line bg-ink-950 px-2.5 py-1.5 text-[11px] leading-snug ${fetchVerdict.tone}`}>
          {fetchVerdict.text}
        </p>
        <div className="space-y-0.5">
          {TIER_ORDER.map((tier) => {
            const tierSources = ALL_SOURCES.filter((s) => s.tier === tier);
            const meta = TIER_META[tier];
            const onCount = tierSources.filter((s) => settings.enabledSources[s.id]).length;
            const allOn = onCount === tierSources.length;
            const unhealthy = tierSources.some((s) => {
              const r = rowById.get(s.id);
              return (
                settings.enabledSources[s.id] &&
                r &&
                (r.health.state === 'failing' || r.health.state === 'unstable')
              );
            });

            return (
              <RailSection
                key={tier}
                nested
                title={
                  <span className={`flex items-center gap-1.5 ${meta.colorClass}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${unhealthy ? 'bg-warn-dark' : meta.dotClass}`} />
                    {meta.label}
                  </span>
                }
                summary={`${onCount}/${tierSources.length}`}
                actions={
                  <button
                    type="button"
                    onClick={() => handleToggleAllTier(tier, !allOn)}
                    title={allOn ? `Turn off all ${meta.label}` : `Turn on all ${meta.label}`}
                    className="font-mono text-[10px] text-ink-500 hover:text-ink-200"
                  >
                    {allOn ? 'None' : 'All'}
                  </button>
                }
              >
                <div className="space-y-0.5">
                  {tierSources.map((src) => {
                    const checked = Boolean(settings.enabledSources[src.id]);
                    const row = rowById.get(src.id);
                    const health = row?.health;
                    const bad =
                      checked &&
                      health &&
                      (health.state === 'unstable' || health.state === 'failing');
                    return (
                      <label
                        key={src.id}
                        title={[
                          src.shortDesc,
                          bad && health
                            ? `${health.state === 'failing' ? 'Failing' : 'Unstable'}: answered ${health.answered} of ${health.runs}${health.timeouts ? `, ${health.timeouts} timed out` : ''}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join('\n')}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-ink-950"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleSourceImmediate(src.id)}
                          className="h-3 w-3 shrink-0 rounded border-ink-line bg-ink-900 accent-accent"
                        />
                        <span className={`truncate text-[11px] ${checked ? 'text-ink-200' : 'text-ink-500'}`}>
                          {src.name}
                        </span>
                        {src.requiresKey && (
                          <span className="rounded bg-ink-900 px-1 font-mono text-[9px] text-ink-400">
                            KEY
                          </span>
                        )}
                        {row && health && (
                          <span
                            title={
                              !checked ? 'Off in Settings' : healthTitle(health, row.origin)
                            }
                            className="ml-auto flex shrink-0 items-center gap-1 font-mono text-[9px] text-ink-500"
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                checked
                                  ? HEALTH_DOT[health.state]
                                  : 'bg-ink-700'
                              }`}
                            />
                            {ORIGIN_LABEL[row.origin]}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </RailSection>
            );
          })}
        </div>
      </RailSection>
    </div>
  );
}
