'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  Crosshair,
  Plus,
  X,
} from 'lucide-react';
import type {
  AddonScope,
  BridgeEntity,
  SearchLens,
  SearchRecord,
  TrailStep,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import {
  buildEraBuckets,
  formatRecordTime,
  type AddonDataset,
  type AddonLeadItem,
} from '@/lib/board/addonData';
import type { LeadHint } from '@/lib/board/leadHints';
import { LeadDetailContent } from './LeadDetailContent';

export interface TimelineAddonPanelProps {
  dataset: AddonDataset;
  trail: TrailStep[];
  scope: AddonScope;
  onChangeScope: (next: AddonScope) => void;
  pinnedIds: Set<string>;
  copiedId: string | null;
  selectedItemNodeId: string | null;
  onSelectItemNodeId: (nodeId: string | null) => void;
  /** Live Orbit spotlight callback when an era bar is active. */
  onEraSpotlightChange: (orbitNodeIds: Set<string> | null) => void;
  onTogglePlaceLead: (stepId: string, record: SearchRecord) => void;
  onTogglePinRecord: (record: SearchRecord) => void;
  onCopyCitation: (record: SearchRecord) => void;
  onLocateItem: (item: AddonLeadItem) => void;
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
  onJumpToEntityInFiles?: (ent: BridgeEntity) => void;
  getHintsForItem?: (item: AddonLeadItem) => LeadHint[];
  isHintLinked?: (anchorNodeId: string, hint: LeadHint) => boolean;
  onAcceptHint?: (anchorNodeId: string, hint: LeadHint) => void;
}

export function TimelineAddonPanel({
  dataset,
  trail,
  scope,
  onChangeScope,
  pinnedIds,
  copiedId,
  selectedItemNodeId,
  onSelectItemNodeId,
  onEraSpotlightChange,
  onTogglePlaceLead,
  onTogglePinRecord,
  onCopyCitation,
  onLocateItem,
  onBranchSearch,
  onJumpToEntityInFiles,
  getHintsForItem,
  isHintLinked,
  onAcceptHint,
}: TimelineAddonPanelProps) {
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [showUndated, setShowUndated] = useState(false);

  const stepById = useMemo(() => new Map(trail.map((s) => [s.id, s])), [trail]);

  const scopedItems = useMemo(
    () => (scope === 'placed' ? dataset.items.filter((it) => it.isPlaced) : dataset.items),
    [dataset.items, scope],
  );

  const { buckets, spanLabel } = useMemo(() => buildEraBuckets(scopedItems), [scopedItems]);

  const activeBucket = useMemo(
    () => (activeBucketId ? buckets.find((b) => b.id === activeBucketId) ?? null : null),
    [buckets, activeBucketId],
  );

  useEffect(() => {
    if (activeBucket) {
      onEraSpotlightChange(new Set(activeBucket.orbitNodeIds));
    } else {
      onEraSpotlightChange(null);
    }
  }, [activeBucket, onEraSpotlightChange]);

  // Clear Orbit date spotlight when leaving the Timeline view
  useEffect(() => {
    return () => onEraSpotlightChange(null);
  }, [onEraSpotlightChange]);

  const datedFeed = useMemo(() => {
    const allowedIds = activeBucket ? new Set(activeBucket.itemIds) : null;
    const dated = scopedItems.filter((it) => {
      if (!it.time) return false;
      if (allowedIds && !allowedIds.has(it.nodeId)) return false;
      return true;
    });
    return dated.sort((a, b) =>
      sortOrder === 'desc'
        ? (b.time?.sortKey ?? 0) - (a.time?.sortKey ?? 0)
        : (a.time?.sortKey ?? 0) - (b.time?.sortKey ?? 0),
    );
  }, [scopedItems, activeBucket, sortOrder]);

  const undatedItems = useMemo(
    () => scopedItems.filter((it) => !it.time),
    [scopedItems],
  );

  const maxBucketCount = useMemo(
    () => Math.max(1, ...buckets.map((b) => b.count)),
    [buckets],
  );

  const selectedItem = useMemo(
    () =>
      selectedItemNodeId
        ? dataset.items.find((it) => it.nodeId === selectedItemNodeId) ?? null
        : null,
    [dataset.items, selectedItemNodeId],
  );
  const selectedStep = selectedItem ? stepById.get(selectedItem.stepId) ?? null : null;
  const selectedHints = useMemo(
    () => (selectedItem && getHintsForItem ? getHintsForItem(selectedItem) : []),
    [selectedItem, getHintsForItem],
  );

  const renderEventRow = (item: AddonLeadItem) => {
    const { record } = item;
    const tierMeta = TIER_META[record.tier];
    const isSelected = selectedItem?.nodeId === item.nodeId;

    return (
      <div
        key={item.nodeId}
        onClick={() => onSelectItemNodeId(isSelected ? null : item.nodeId)}
        className={`group flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
          isSelected
            ? 'border-accent/60 bg-accent/[0.08]'
            : 'border-transparent hover:border-ink-800 hover:bg-ink-950/70'
        }`}
      >
        <span
          className={`w-[86px] shrink-0 rounded-md border px-2 py-0.5 text-center font-mono text-[10px] font-semibold ${
            item.time
              ? 'border-accent/35 bg-accent/10 text-accent'
              : 'border-ink-800 bg-ink-950 text-ink-500'
          }`}
        >
          {item.time ? formatRecordTime(item.time) : 'Undated'}
        </span>

        <span
          title={tierMeta.label}
          className={`h-2 w-2 shrink-0 rounded-full ${tierMeta.dotClass}`}
        />

        <span className="min-w-0 flex-1 truncate font-medium text-ink-100 group-hover:text-white" title={record.title}>
          {record.title}
        </span>

        <span className="hidden sm:inline-block shrink-0 max-w-[120px] truncate rounded-md border border-ink-800 bg-ink-950 px-2 py-0.5 font-mono text-[10px] text-ink-300">
          {record.sourceName}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePlaceLead(item.stepId, record);
          }}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
            item.isPlaced
              ? 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
              : 'border-ink-700 bg-ink-950 text-ink-300 hover:border-accent/50 hover:text-accent'
          }`}
        >
          {item.isPlaced ? <Check className="h-2.5 w-2.5" /> : <Plus className="h-2.5 w-2.5" />}
          {item.isPlaced ? 'On board' : 'Place'}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onLocateItem(item);
          }}
          title="Locate on Orbit"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-ink-800 bg-ink-950 text-ink-400 transition hover:border-accent/60 hover:text-accent"
        >
          <Crosshair className="h-3 w-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top Controls + Era Scrubber Histogram */}
      <div className="shrink-0 border-b border-ink-800/80 px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-ink-800 bg-ink-950 p-0.5 font-mono text-[10.5px]">
              <button
                type="button"
                onClick={() => onChangeScope('all')}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  scope === 'all'
                    ? 'bg-ink-800 font-semibold text-ink-50'
                    : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                All {dataset.datedCount}
              </button>
              <button
                type="button"
                onClick={() => onChangeScope('placed')}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  scope === 'placed'
                    ? 'bg-accent/20 font-semibold text-accent'
                    : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                Placed {scopedItems.filter((it) => it.isPlaced && it.time).length}
              </button>
            </div>
            {spanLabel && (
              <span className="font-mono text-[10.5px] text-ink-400">
                {spanLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {activeBucket && (
              <button
                type="button"
                onClick={() => setActiveBucketId(null)}
                className="inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
              >
                {activeBucket.label} · {activeBucket.count}
                <X className="h-3 w-3" />
              </button>
            )}

            {undatedItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowUndated((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] transition ${
                  showUndated
                    ? 'border-ink-600 bg-ink-800 text-ink-100'
                    : 'border-ink-800 bg-ink-950 text-ink-400 hover:text-ink-200'
                }`}
              >
                Undated ({undatedItems.length})
                <ChevronDown className={`h-3 w-3 transition-transform ${showUndated ? 'rotate-180' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1 rounded-full border border-ink-800 bg-ink-950 px-2.5 py-0.5 font-mono text-[10px] text-ink-300 hover:border-ink-600 hover:text-ink-100"
            >
              <ArrowDownUp className="h-3 w-3" />
              {sortOrder === 'desc' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </div>

        {/* Interactive Density Histogram Scrubber */}
        {buckets.length > 0 ? (
          <div className="overflow-x-auto pb-0.5">
            <div className="flex min-w-[360px] items-end gap-1.5 pt-2">
              {buckets.map((bucket) => {
                const active = activeBucketId === bucket.id;
                const heightPx = Math.max(10, Math.round((bucket.count / maxBucketCount) * 52));
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    onClick={() => setActiveBucketId((cur) => (cur === bucket.id ? null : bucket.id))}
                    title={`${bucket.label}: ${bucket.count} dated lead${bucket.count === 1 ? '' : 's'} (click to filter & spotlight Orbit)`}
                    className="group flex min-w-[34px] flex-1 flex-col items-center gap-1 focus:outline-none"
                  >
                    <span
                      className={`font-mono text-[9.5px] leading-none transition ${
                        active ? 'font-bold text-accent' : 'text-ink-500 group-hover:text-ink-200'
                      }`}
                    >
                      {bucket.count}
                    </span>
                    <div className="flex h-[54px] w-full items-end justify-center">
                      <span
                        style={{ height: `${heightPx}px` }}
                        className={`w-full max-w-[36px] rounded-t-md transition ${
                          active
                            ? 'bg-accent shadow-[0_0_12px_rgba(45,212,191,0.35)]'
                            : 'bg-ink-700/80 group-hover:bg-accent/65'
                        }`}
                      />
                    </div>
                    <span
                      className={`truncate font-mono text-[9.5px] leading-none ${
                        active ? 'font-bold text-accent' : 'text-ink-400 group-hover:text-ink-100'
                      }`}
                    >
                      {bucket.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="py-2 text-xs text-ink-500">
            No dated leads in this scope yet. Switch to All leads or inspect Undated items below.
          </p>
        )}
      </div>

      {/* Main Split: Chronological Event Feed + Shared LeadDetailContent */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          data-scrollable="true"
          className="min-w-0 flex-1 overflow-y-auto px-3 py-2.5 space-y-1"
        >
          {datedFeed.map(renderEventRow)}

          {showUndated && undatedItems.length > 0 && (
            <div className="mt-4 space-y-1 border-t border-dashed border-ink-800 pt-3">
              <p className="px-2 font-mono text-[10px] uppercase tracking-wider text-ink-500">
                Undated Leads ({undatedItems.length})
              </p>
              {undatedItems.map(renderEventRow)}
            </div>
          )}

          {datedFeed.length === 0 && !showUndated && (
            <div className="rounded-xl border border-dashed border-ink-800 py-10 text-center text-xs text-ink-400">
              No dated events match this selection.
            </div>
          )}
        </div>

        {selectedItem && (
          <aside
            data-scrollable="true"
            className="hidden lg:block w-[320px] xl:w-[360px] shrink-0 overflow-y-auto border-l border-ink-800 bg-ink-950/55 p-4"
          >
            <LeadDetailContent
              record={selectedItem.record}
              recordIndex={selectedItem.recordIndex}
              step={selectedStep}
              nodeId={selectedItem.nodeId}
              isPlaced={selectedItem.isPlaced}
              isPinned={pinnedIds.has(selectedItem.record.id)}
              isCopied={copiedId === selectedItem.record.id}
              leadHints={selectedHints}
              isHintLinked={
                isHintLinked ? (h) => isHintLinked(selectedItem.nodeId, h) : undefined
              }
              onAcceptHint={
                onAcceptHint ? (h) => onAcceptHint(selectedItem.nodeId, h) : undefined
              }
              onTogglePlace={() => onTogglePlaceLead(selectedItem.stepId, selectedItem.record)}
              onLocate={() => onLocateItem(selectedItem)}
              onCopyCitation={onCopyCitation}
              onTogglePinRecord={onTogglePinRecord}
              onBranchSearch={onBranchSearch}
              onSelectEntityFilter={onJumpToEntityInFiles}
              onClose={() => onSelectItemNodeId(null)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
