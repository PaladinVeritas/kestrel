'use client';

import React, { useMemo } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Crosshair,
  GitBranch,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BridgeEntity,
  SearchLens,
  SearchRecord,
  TrailStep,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { sanitizeExternalUrl } from '@/lib/security';
import { explainEntityLink, shortReason } from '@/lib/board/linkReason';
import type { LeadHint } from '@/lib/board/leadHints';
import { WaybackCheckButton } from './WaybackCheckButton';
import { LinkExcerpt } from './LinkExcerpt';

export interface LeadDetailContentProps {
  /** Record being inspected (mutually exclusive with `entity`). */
  record?: SearchRecord | null;
  recordIndex?: number;
  /** Entity being inspected (mutually exclusive with `record`). */
  entity?: BridgeEntity | null;
  step: TrailStep | null;
  nodeId?: string;
  isPlaced?: boolean;
  isPinned: boolean;
  isCopied: boolean;
  leadHints?: LeadHint[];
  isHintLinked?: (hint: LeadHint) => boolean;
  onAcceptHint?: (hint: LeadHint) => void;
  onTogglePlace?: () => void;
  onLocate?: () => void;
  onCopyCitation?: (rec: SearchRecord) => void;
  onTogglePinRecord?: (rec: SearchRecord) => void;
  onTogglePinEntity?: (ent: BridgeEntity) => void;
  onBranchSearch?: (
    query: string,
    lens?: SearchLens,
    opts?: {
      parentStepId?: string;
      spawnedFromNodeId?: string;
      spawnedFromLabel?: string;
      trailLabel?: string;
    },
  ) => void;
  onSelectEntityFilter?: (ent: BridgeEntity) => void;
  onClose?: () => void;
  /** Compact mode when rendered inside the floating Orbit Card Inspector. */
  compact?: boolean;
}

const CIRCLE_BTN =
  'flex flex-col items-center gap-1 group text-ink-300 hover:text-ink-50 transition';
const CIRCLE_ICON =
  'flex h-8 w-8 items-center justify-center rounded-full border border-ink-800 bg-ink-950 transition group-hover:border-accent/50 group-hover:text-accent';

/**
 * Single canonical detail inspector shared by both the Unified Workspace Sheet's
 * right split pane and the lightweight floating OrbitCardInspector popover.
 */
export function LeadDetailContent({
  record,
  recordIndex,
  entity,
  step,
  nodeId,
  isPlaced = false,
  isPinned,
  isCopied,
  leadHints = [],
  isHintLinked,
  onAcceptHint,
  onTogglePlace,
  onLocate,
  onCopyCitation,
  onTogglePinRecord,
  onTogglePinEntity,
  onBranchSearch,
  onSelectEntityFilter,
  onClose,
  compact = false,
}: LeadDetailContentProps) {
  const response = step?.response ?? null;

  const connectedEntities = useMemo(() => {
    if (!record || !response) return [];
    return response.graph.entities.filter((e) => e.recordIds.includes(record.id));
  }, [record, response]);

  const entityRecords = useMemo(() => {
    if (!entity || !response) return [];
    return response.records.filter((r) => entity.recordIds.includes(r.id));
  }, [entity, response]);

  if (!record && !entity) return null;

  if (entity) {
    return (
      <div className={`space-y-3.5 ${compact ? 'text-xs' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-block rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 font-mono text-[10px] uppercase text-accent">
              {entity.kind.replace('_', ' ')} · {entity.sourceCount} src
            </span>
            <h3 className="mt-1.5 text-sm font-semibold leading-snug text-ink-50">
              {entity.name}
            </h3>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onTogglePinEntity && (
              <button
                type="button"
                onClick={() => onTogglePinEntity(entity)}
                title={isPinned ? 'Unpin entity' : 'Pin entity to Case File'}
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                  isPinned
                    ? 'border-accent/60 bg-accent/15 text-accent'
                    : 'border-ink-800 bg-ink-950 text-ink-300 hover:border-ink-600 hover:text-ink-50'
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close inspector"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-ink-800 bg-ink-950 text-ink-400 hover:border-ink-600 hover:text-ink-50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {entity.inCaseFile && (
          <div className="flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-[11px] text-ink-100">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">
              In Case: <strong>{entity.caseNames?.join(', ')}</strong>
            </span>
          </div>
        )}

        {onBranchSearch && step && (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                onBranchSearch(entity.name, step.lens, {
                  parentStepId: step.id,
                  spawnedFromNodeId: nodeId,
                  spawnedFromLabel: entity.name,
                })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-ink-950 transition hover:brightness-110"
            >
              <Compass className="h-3.5 w-3.5" />
              Branch Entity
            </button>
            <button
              type="button"
              onClick={() =>
                onBranchSearch(`${step.response.queryPlan.coreQuery} ${entity.name}`, step.lens, {
                  parentStepId: step.id,
                  spawnedFromNodeId: nodeId,
                  spawnedFromLabel: entity.name,
                  trailLabel: `+ ${entity.name}`,
                })
              }
              className="rounded-xl border border-ink-800 bg-ink-950 px-2.5 py-1.5 text-xs text-ink-200 hover:border-ink-600"
            >
              + Topic
            </button>
          </div>
        )}

        {entityRecords.length > 0 && (
          <div className="space-y-1.5 border-t border-ink-800 pt-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
              Connected Leads ({entityRecords.length})
            </p>
            <div className="space-y-1.5">
              {entityRecords.slice(0, 8).map((rec) => {
                const safeHref = sanitizeExternalUrl(rec.url);
                const reason = explainEntityLink(entity, rec);
                return (
                  <a
                    key={rec.id}
                    href={safeHref || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group block rounded-lg border border-ink-800 bg-ink-950/75 p-2 hover:border-ink-600"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink-400">
                      <span className="truncate">
                        {rec.sourceName} · {shortReason(reason.via)}
                      </span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 group-hover:text-ink-100" />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] font-medium text-ink-100">
                      {rec.title}
                    </p>
                    {reason.via !== 'title' && (
                      <LinkExcerpt
                        reason={reason}
                        className="mt-1 block text-[10.5px] leading-snug text-ink-400"
                        markClassName="rounded-sm bg-accent/25 px-0.5 text-ink-50"
                      />
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!record) return null;

  const safeHref = sanitizeExternalUrl(record.url);
  const tierMeta = TIER_META[record.tier];

  return (
    <div className="space-y-3.5">
      {/* Header: Meta Pills + Close */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {recordIndex !== undefined && (
            <span className="rounded border border-ink-700 bg-ink-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-200">
              [{recordIndex}]
            </span>
          )}
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${tierMeta.badgeClass}`}>
            {record.sourceName}
          </span>
          {record.date && (
            <span className="font-mono text-[10px] text-ink-400">
              {record.date.slice(0, 10)}
            </span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail pane"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-ink-800 bg-ink-950 text-ink-400 transition hover:border-ink-600 hover:text-ink-50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Title & Authors */}
      <div>
        <h3 className="text-[13.5px] font-semibold leading-snug text-ink-50">
          {record.title}
        </h3>
        {record.authors.length > 0 && (
          <p className="mt-1 text-[11px] text-ink-400">
            By {record.authors.join(', ')}
          </p>
        )}
      </div>

      {/* Snippet */}
      {record.snippet && (
        <p className="text-xs leading-relaxed text-ink-300">
          {record.snippet}
        </p>
      )}

      {/* Miniature Circular Action Strip */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-y border-ink-800/80 py-2.5">
        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original source"
            className={CIRCLE_BTN}
          >
            <span className={CIRCLE_ICON}>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono text-[9.5px]">Open</span>
          </a>
        )}
        {onCopyCitation && (
          <button
            type="button"
            onClick={() => onCopyCitation(record)}
            title="Copy citation"
            className={CIRCLE_BTN}
          >
            <span className={`${CIRCLE_ICON} ${isCopied ? 'border-accent/60 text-accent' : ''}`}>
              {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </span>
            <span className="font-mono text-[9.5px]">{isCopied ? 'Copied' : 'Copy'}</span>
          </button>
        )}
        {onTogglePinRecord && (
          <button
            type="button"
            onClick={() => onTogglePinRecord(record)}
            title={isPinned ? 'Unpin from Case File' : 'Pin to Case File'}
            className={CIRCLE_BTN}
          >
            <span
              className={`${CIRCLE_ICON} ${
                isPinned ? 'border-accent/60 bg-accent/15 text-accent' : ''
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
            </span>
            <span className="font-mono text-[9.5px]">{isPinned ? 'Pinned' : 'Pin'}</span>
          </button>
        )}
        {onTogglePlace && (
          <button
            type="button"
            onClick={onTogglePlace}
            title={isPlaced ? 'Remove from Orbit board' : 'Place onto Orbit board'}
            className={CIRCLE_BTN}
          >
            <span
              className={`${CIRCLE_ICON} ${
                isPlaced ? 'border-accent/60 bg-accent/15 text-accent' : ''
              }`}
            >
              {isPlaced ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </span>
            <span className="font-mono text-[9.5px]">{isPlaced ? 'Placed' : 'Place'}</span>
          </button>
        )}
        {onLocate && (
          <button
            type="button"
            onClick={onLocate}
            title="Locate on Orbit board"
            className={CIRCLE_BTN}
          >
            <span className={CIRCLE_ICON}>
              <Crosshair className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono text-[9.5px]">Locate</span>
          </button>
        )}
        {onBranchSearch && step && (
          <button
            type="button"
            onClick={() =>
              onBranchSearch(record.title, step.lens, {
                parentStepId: step.id,
                spawnedFromNodeId: nodeId,
                spawnedFromLabel: record.title.slice(0, 32),
              })
            }
            title="Branch follow-up search from this lead"
            className={CIRCLE_BTN}
          >
            <span className={CIRCLE_ICON}>
              <GitBranch className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono text-[9.5px]">Branch</span>
          </button>
        )}
      </div>

      {/* On-Demand Wayback Check */}
      {safeHref && (
        <WaybackCheckButton key={nodeId ?? record.id} url={record.url} compact />
      )}

      {/* Might Connect Hints */}
      {leadHints.length > 0 && onAcceptHint && (
        <div className="space-y-1.5 border-t border-ink-800/80 pt-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
            Might Connect · Your Call
          </p>
          <div className="space-y-1.5">
            {leadHints.map((hint) => {
              const linked = isHintLinked ? isHintLinked(hint) : false;
              return (
                <div
                  key={`${hint.stepId}:${hint.record.id}`}
                  className="flex items-start justify-between gap-2 rounded-lg border border-ink-800 bg-ink-950/70 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-ink-100" title={hint.record.title}>
                      {hint.record.title}
                    </p>
                    <p className="truncate font-mono text-[10px] text-ink-400" title={hint.why}>
                      {step && hint.stepId !== step.id ? `Hop ${hint.hopIndex + 1} · ` : ''}
                      {hint.record.sourceName} · {hint.why}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={linked}
                    onClick={() => onAcceptHint(hint)}
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                      linked
                        ? 'border-accent/40 bg-accent/15 text-accent'
                        : 'border-ink-700 bg-ink-900 text-ink-200 hover:border-accent/50 hover:text-accent'
                    }`}
                  >
                    {linked ? 'Linked' : '+ Link'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bridge Entities */}
      {connectedEntities.length > 0 && (
        <div className="space-y-1.5 border-t border-ink-800/80 pt-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
            Bridge Entities ({connectedEntities.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {connectedEntities.map((ent) => {
              const reason = explainEntityLink(ent, record);
              return (
                <button
                  key={ent.id}
                  type="button"
                  onClick={() => onSelectEntityFilter?.(ent)}
                  title={`${ent.name} (${shortReason(reason.via)} · ${ent.sourceCount} sources) — filter Files`}
                  className="inline-flex items-center gap-1 rounded-full border border-ink-700/80 bg-ink-950 px-2.5 py-0.5 text-[11px] text-ink-200 transition hover:border-accent/60 hover:text-accent"
                >
                  <span className="truncate max-w-[160px]">{ent.name}</span>
                  <span className="font-mono text-[9.5px] text-ink-500">
                    {ent.sourceCount}s
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
