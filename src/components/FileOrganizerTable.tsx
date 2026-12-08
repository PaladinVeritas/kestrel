'use client';

import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronRight,
  Crosshair,
  GitBranch,
  GripVertical,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AddonScope,
  BridgeEntity,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceTier,
  TrailStep,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { LEAD_DRAG_TYPE } from '@/lib/board/orbitLayout';
import type { AddonDataset, AddonLeadItem } from '@/lib/board/addonData';
import { formatRecordTime } from '@/lib/board/addonData';
import type { LeadHint } from '@/lib/board/leadHints';
import { LeadDetailContent } from './LeadDetailContent';

export type OrganizerGroupBy = 'entity' | 'tier' | 'hop' | 'status' | 'flat';
export type OrganizerSortBy = 'rank' | 'date_desc' | 'date_asc' | 'source' | 'bridges';

const TIER_ORDER: SourceTier[] = ['primary', 'scholarship', 'archive', 'community', 'open_web'];

const EXACT_MATCH_REASONS = new Set([
  'proximity',
  'person:full-name',
  'handle:exact',
  'osint:verified-target',
  'operator:exact-phrase',
]);

export interface FileOrganizerTableProps {
  dataset: AddonDataset;
  trail: TrailStep[];
  scope: AddonScope;
  onChangeScope: (next: AddonScope) => void;
  pinnedIds: Set<string>;
  copiedId: string | null;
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
  onTogglePlaceLead: (stepId: string, record: SearchRecord) => void;
  onBulkPlaceLeads: (items: Array<{ stepId: string; record: SearchRecord }>) => void;
  onBulkRemoveLeads: (nodeIds: string[]) => void;
  onPlaceTopFromSource: (stepId: string, sourceId: SourceId, count?: number) => void;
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
  getHintsForItem?: (item: AddonLeadItem) => LeadHint[];
  isHintLinked?: (anchorNodeId: string, hint: LeadHint) => boolean;
  onAcceptHint?: (anchorNodeId: string, hint: LeadHint) => void;
}

interface LeadGroup {
  key: string;
  label: string;
  meta: string;
  dotClass?: string;
  entity?: BridgeEntity;
  items: AddonLeadItem[];
}

export function FileOrganizerTable({
  dataset,
  trail,
  scope,
  onChangeScope,
  pinnedIds,
  copiedId,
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
  onTogglePlaceLead,
  onBulkPlaceLeads,
  onBulkRemoveLeads,
  onPlaceTopFromSource,
  onTogglePinRecord,
  onCopyCitation,
  onLocateItem,
  onBranchSearch,
  getHintsForItem,
  isHintLinked,
  onAcceptHint,
}: FileOrganizerTableProps) {
  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState<OrganizerGroupBy>('tier');
  const [sortBy, setSortBy] = useState<OrganizerSortBy>('rank');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const stepById = useMemo(() => new Map(trail.map((s) => [s.id, s])), [trail]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = dataset.items.filter((it) => {
      if (scope === 'placed' && !it.isPlaced) return false;
      if (tierFilter !== 'all' && it.record.tier !== tierFilter) return false;
      if (sourceFilter !== 'all' && it.record.sourceId !== sourceFilter) return false;
      if (entityFilter && !it.entities.some((e) => e.normalized === entityFilter.normalized)) {
        return false;
      }
      if (recordIdFilter && !recordIdFilter.ids.has(it.record.id)) return false;
      if (q) {
        const hay = [
          it.record.title,
          it.record.sourceName,
          it.record.snippet,
          it.stepLabel,
          ...it.record.authors,
          ...it.entities.map((e) => e.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'date_desc') {
      return [...out].sort((a, b) => (b.time?.sortKey ?? -1) - (a.time?.sortKey ?? -1));
    }
    if (sortBy === 'date_asc') {
      return [...out].sort(
        (a, b) => (a.time?.sortKey ?? Number.MAX_SAFE_INTEGER) - (b.time?.sortKey ?? Number.MAX_SAFE_INTEGER),
      );
    }
    if (sortBy === 'source') {
      return [...out].sort((a, b) => a.record.sourceName.localeCompare(b.record.sourceName));
    }
    if (sortBy === 'bridges') {
      return [...out].sort((a, b) => b.entities.length - a.entities.length);
    }
    return out;
  }, [dataset.items, scope, tierFilter, sourceFilter, entityFilter, recordIdFilter, query, sortBy]);

  const groups = useMemo<LeadGroup[]>(() => {
    if (groupBy === 'flat') {
      return [{ key: 'all', label: 'All files', meta: `${filtered.length}`, items: filtered }];
    }

    if (groupBy === 'tier') {
      return TIER_ORDER.map((tier) => {
        const items = filtered.filter((it) => it.record.tier === tier);
        return {
          key: `tier:${tier}`,
          label: TIER_META[tier].label,
          meta: `${items.length} file${items.length === 1 ? '' : 's'}`,
          dotClass: TIER_META[tier].dotClass,
          items,
        };
      }).filter((g) => g.items.length > 0);
    }

    if (groupBy === 'hop') {
      return trail
        .map((step, idx) => {
          const items = filtered.filter((it) => it.stepId === step.id);
          return {
            key: `hop:${step.id}`,
            label: `#${idx + 1} · ${step.label}`,
            meta: `${items.length} file${items.length === 1 ? '' : 's'}`,
            items,
          };
        })
        .filter((g) => g.items.length > 0);
    }

    if (groupBy === 'status') {
      const placed = filtered.filter((it) => it.isPlaced);
      const unplaced = filtered.filter((it) => !it.isPlaced);
      const res: LeadGroup[] = [];
      if (placed.length > 0) {
        res.push({
          key: 'status:placed',
          label: 'On Orbit Board',
          meta: `${placed.length} placed`,
          dotClass: 'bg-accent',
          items: placed,
        });
      }
      if (unplaced.length > 0) {
        res.push({
          key: 'status:unplaced',
          label: 'Unplaced Leads',
          meta: `${unplaced.length} available`,
          dotClass: 'bg-ink-500',
          items: unplaced,
        });
      }
      return res;
    }

    // groupBy === 'entity': replaces Matrix's entity×document cross-reference cleanly with horizontal groups
    const visibleIds = new Set(filtered.map((it) => it.nodeId));
    const itemById = new Map(filtered.map((it) => [it.nodeId, it]));
    const assigned = new Set<string>();
    const out: LeadGroup[] = [];

    for (const ent of dataset.entities.slice(0, 24)) {
      const matched = ent.recordNodeIds
        .filter((id) => visibleIds.has(id))
        .map((id) => itemById.get(id)!)
        .filter(Boolean);
      if (matched.length === 0) continue;
      for (const m of matched) assigned.add(m.nodeId);
      out.push({
        key: `ent:${ent.entity.normalized}`,
        label: ent.entity.name,
        meta: `${ent.entity.sourceCount} src · ${matched.length} file${matched.length === 1 ? '' : 's'}`,
        dotClass: ent.entity.sourceCount >= 2 ? 'bg-accent' : 'bg-ink-400',
        entity: ent.entity,
        items: matched,
      });
    }

    const ungrouped = filtered.filter((it) => !assigned.has(it.nodeId));
    if (ungrouped.length > 0) {
      out.push({
        key: 'ent:__other__',
        label: 'Other Files',
        meta: `${ungrouped.length} file${ungrouped.length === 1 ? '' : 's'}`,
        dotClass: 'bg-ink-500',
        items: ungrouped,
      });
    }
    return out;
  }, [groupBy, filtered, trail, dataset.entities]);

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

  const checkedItems = useMemo(
    () => filtered.filter((it) => checkedIds.has(it.nodeId)),
    [filtered, checkedIds],
  );

  const toggleChecked = (nodeId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const toggleGroupChecked = (items: AddonLeadItem[]) => {
    const allChecked = items.every((it) => checkedIds.has(it.nodeId));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const it of items) {
        if (allChecked) next.delete(it.nodeId);
        else next.add(it.nodeId);
      }
      return next;
    });
  };

  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const anyFilterActive =
    tierFilter !== 'all' ||
    sourceFilter !== 'all' ||
    Boolean(entityFilter) ||
    Boolean(recordIdFilter);

  const sourceUnplacedCount =
    sourceFilter === 'all'
      ? 0
      : filtered.filter((it) => it.record.sourceId === sourceFilter && !it.isPlaced).length;
  const sourceTopStepId =
    sourceFilter !== 'all' ? filtered[0]?.stepId ?? trail[0]?.id : undefined;

  const renderRow = (item: AddonLeadItem) => {
    const { record } = item;
    const tierMeta = TIER_META[record.tier];
    const isSelected = selectedItem?.nodeId === item.nodeId;
    const isChecked = checkedIds.has(item.nodeId);
    const isPinned = pinnedIds.has(record.id);
    const isExact = record.matchReasons?.some((r) => EXACT_MATCH_REASONS.has(r));

    const handleDragStart = (e: React.DragEvent) => {
      e.dataTransfer.setData(
        LEAD_DRAG_TYPE,
        JSON.stringify({ stepId: item.stepId, recordId: record.id }),
      );
      e.dataTransfer.effectAllowed = 'copy';
    };

    return (
      <div
        key={`${groupBy}:${item.nodeId}`}
        draggable
        onDragStart={handleDragStart}
        onClick={() => onSelectItemNodeId(isSelected ? null : item.nodeId)}
        className={`group flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
          isSelected
            ? 'border-accent/60 bg-accent/[0.08]'
            : 'border-transparent hover:border-ink-800 hover:bg-ink-950/70'
        }`}
      >
        {/* Checkbox */}
        <input
          type="checkbox"
          checked={isChecked}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleChecked(item.nodeId)}
          aria-label={`Select ${record.title}`}
          className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-ink-700 bg-ink-950 accent-accent"
        />

        {/* Drag handle */}
        <span
          title="Drag onto Orbit (in Peek mode)"
          className="hidden sm:inline-flex shrink-0 cursor-grab text-ink-600 group-hover:text-ink-400 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>

        {/* Tier dot */}
        <span
          title={tierMeta.label}
          className={`h-2 w-2 shrink-0 rounded-full ${tierMeta.dotClass}`}
        />

        {/* Title & Index */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="shrink-0 font-mono text-[10px] text-ink-500">
            [{item.recordIndex}]
          </span>
          <span className="truncate font-medium text-ink-100 group-hover:text-white" title={record.title}>
            {record.title}
          </span>
          {isExact && (
            <span className="hidden md:inline shrink-0 rounded-full border border-accent/35 bg-accent/10 px-1.5 py-px font-mono text-[9px] font-semibold text-accent">
              Exact
            </span>
          )}
          {item.hopIndexes.length > 1 && (
            <span
              title={`Found across hops ${item.hopIndexes.map((h) => `#${h + 1}`).join(', ')}`}
              className="hidden md:inline shrink-0 rounded bg-ink-850 px-1 font-mono text-[9px] text-ink-400"
            >
              H{item.hopIndexes.map((h) => h + 1).join('·')}
            </span>
          )}
        </div>

        {/* Source pill */}
        <span className="hidden sm:inline-block shrink-0 max-w-[120px] truncate rounded-md border border-ink-800 bg-ink-950 px-2 py-0.5 font-mono text-[10px] text-ink-300">
          {record.sourceName}
        </span>

        {/* Date */}
        <span className="hidden md:inline-block w-[74px] shrink-0 text-right font-mono text-[10px] text-ink-400">
          {item.time ? formatRecordTime(item.time) : '—'}
        </span>

        {/* Horizontal Entity Chips (max 2, zero rotated vertical pills) */}
        <div className="hidden xl:flex shrink-0 items-center gap-1 max-w-[200px] overflow-hidden">
          {item.entities.slice(0, 2).map((ent) => (
            <button
              key={ent.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeEntityFilter(ent);
              }}
              title={`Filter by ${ent.name}`}
              className="truncate max-w-[96px] rounded-full border border-ink-800 bg-ink-950 px-2 py-0.5 text-[10px] text-ink-300 hover:border-accent/50 hover:text-accent"
            >
              {ent.name}
            </button>
          ))}
        </div>

        {/* Pin toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePinRecord(record);
          }}
          title={isPinned ? 'Pinned to Case File' : 'Pin to Case File'}
          className={`hidden sm:inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${
            isPinned
              ? 'text-accent'
              : 'text-ink-500 opacity-0 group-hover:opacity-100 hover:text-ink-100'
          }`}
        >
          <Bookmark className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
        </button>

        {/* Single Board Status Toggle Pill (EITHER On board OR + Place) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePlaceLead(item.stepId, record);
          }}
          title={item.isPlaced ? 'Remove from Orbit board' : 'Place onto Orbit board'}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
            item.isPlaced
              ? 'border-accent/50 bg-accent/15 text-accent hover:bg-accent/25'
              : 'border-ink-700 bg-ink-950 text-ink-300 hover:border-accent/50 hover:text-accent'
          }`}
        >
          {item.isPlaced ? <Check className="h-2.5 w-2.5" /> : <Plus className="h-2.5 w-2.5" />}
          {item.isPlaced ? 'On board' : 'Place'}
        </button>

        {/* Locate on Orbit */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onLocateItem(item);
          }}
          title={item.isPlaced ? 'Locate card on Orbit' : 'Locate parent pod on Orbit'}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-ink-800 bg-ink-950 text-ink-400 transition hover:border-accent/60 hover:text-accent"
        >
          <Crosshair className="h-3 w-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact 1-Line Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-800/80 px-4 py-2.5">
        {/* Search */}
        <div className="relative min-w-[160px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files, sources, entities..."
            className="w-full rounded-lg border border-ink-800 bg-ink-950 py-1.5 pl-8 pr-7 text-xs text-ink-100 placeholder:text-ink-500 focus:border-accent/60 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1.5 text-ink-500 hover:text-ink-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Scope Pills */}
        <div className="inline-flex shrink-0 rounded-full border border-ink-800 bg-ink-950 p-0.5 font-mono text-[10.5px]">
          <button
            type="button"
            onClick={() => onChangeScope('all')}
            className={`rounded-full px-2.5 py-1 transition ${
              scope === 'all'
                ? 'bg-ink-800 font-semibold text-ink-50'
                : 'text-ink-400 hover:text-ink-200'
            }`}
          >
            All {dataset.items.length}
          </button>
          <button
            type="button"
            onClick={() => onChangeScope('placed')}
            className={`rounded-full px-2.5 py-1 transition ${
              scope === 'placed'
                ? 'bg-accent/20 font-semibold text-accent'
                : 'text-ink-400 hover:text-ink-200'
            }`}
          >
            Placed {dataset.placedCount}
          </button>
        </div>

        {/* Group-By Pills */}
        <div className="flex items-center gap-1">
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-wider text-ink-500">
            Group
          </span>
          <div className="inline-flex rounded-full border border-ink-800 bg-ink-950 p-0.5 text-[11px]">
            {(
              [
                { id: 'tier', label: 'Tier' },
                { id: 'entity', label: 'Entity' },
                { id: 'hop', label: 'Hop' },
                { id: 'status', label: 'Status' },
                { id: 'flat', label: 'Flat' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroupBy(opt.id)}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  groupBy === opt.id
                    ? 'bg-accent/15 font-semibold text-accent'
                    : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sort */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as OrganizerSortBy)}
          aria-label="Sort files"
          className="ml-auto rounded-lg border border-ink-800 bg-ink-950 px-2 py-1 text-[11px] text-ink-300 outline-none focus:border-accent/60"
        >
          <option value="rank">Sort: Rank</option>
          <option value="date_desc">Sort: Newest</option>
          <option value="date_asc">Sort: Oldest</option>
          <option value="source">Sort: Source</option>
          <option value="bridges">Sort: Bridges</option>
        </select>
      </div>

      {/* Contextual Active Filters or Bulk Actions Strip (Only renders when active) */}
      {(anyFilterActive || checkedItems.length > 0) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-ink-800/70 bg-ink-950/60 px-4 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {tierFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeTierFilter('all')}
                className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${TIER_META[tierFilter].dotClass}`} />
                {TIER_META[tierFilter].label}
                <X className="h-3 w-3" />
              </button>
            )}
            {sourceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeSourceFilter('all')}
                className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
              >
                Source: {filtered[0]?.record.sourceName ?? sourceFilter}
                <X className="h-3 w-3" />
              </button>
            )}
            {entityFilter && (
              <button
                type="button"
                onClick={() => onChangeEntityFilter(null)}
                className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
              >
                Entity: {entityFilter.name}
                <X className="h-3 w-3" />
              </button>
            )}
            {recordIdFilter && (
              <button
                type="button"
                onClick={onClearRecordIdFilter}
                className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
              >
                Shared: {recordIdFilter.label}
                <X className="h-3 w-3" />
              </button>
            )}
            {sourceFilter !== 'all' && sourceUnplacedCount > 0 && sourceTopStepId && (
              <button
                type="button"
                onClick={() => onPlaceTopFromSource(sourceTopStepId, sourceFilter, Math.min(3, sourceUnplacedCount))}
                className="inline-flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-ink-200 hover:border-accent/50 hover:text-accent"
              >
                <Plus className="h-3 w-3" />
                Place top {Math.min(3, sourceUnplacedCount)}
              </button>
            )}
          </div>

          {checkedItems.length > 0 && (
            <div className="flex items-center gap-1.5 font-mono text-[10.5px]">
              <span className="text-ink-400">{checkedItems.length} selected</span>
              <button
                type="button"
                onClick={() => {
                  const toPlace = checkedItems
                    .filter((it) => !it.isPlaced)
                    .map((it) => ({ stepId: it.stepId, record: it.record }));
                  if (toPlace.length > 0) onBulkPlaceLeads(toPlace);
                  setCheckedIds(new Set());
                }}
                className="inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent/15 px-2.5 py-0.5 font-semibold text-accent hover:bg-accent/25"
              >
                <Plus className="h-3 w-3" />
                Place
              </button>
              <button
                type="button"
                onClick={() => {
                  const toRemove = checkedItems.flatMap((it) =>
                    it.placedNodeIds.length > 0 ? it.placedNodeIds : it.isPlaced ? [it.nodeId] : [],
                  );
                  if (toRemove.length > 0) onBulkRemoveLeads(toRemove);
                  setCheckedIds(new Set());
                }}
                className="inline-flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-0.5 text-ink-300 hover:border-danger-dark/60 hover:text-danger-dark"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
              <button
                type="button"
                onClick={() => {
                  for (const it of checkedItems) {
                    if (!pinnedIds.has(it.record.id)) onTogglePinRecord(it.record);
                  }
                  setCheckedIds(new Set());
                }}
                className="inline-flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-0.5 text-ink-300 hover:border-ink-500 hover:text-ink-100"
              >
                <Bookmark className="h-3 w-3" />
                Pin
              </button>
              <button
                type="button"
                onClick={() => setCheckedIds(new Set())}
                className="rounded-full px-1.5 py-0.5 text-ink-500 hover:text-ink-200"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Split Body: Compact File Table + Shared Inline LeadDetailContent */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          data-scrollable="true"
          className="min-w-0 flex-1 overflow-y-auto px-3 py-2.5 space-y-3"
        >
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-800 py-12 text-center">
              <p className="text-sm font-medium text-ink-300">
                {scope === 'placed' && dataset.placedCount === 0
                  ? 'No leads placed on your Orbit board yet.'
                  : 'No files match the current filter.'}
              </p>
              <div className="mt-3 flex gap-2">
                {scope === 'placed' && (
                  <button
                    type="button"
                    onClick={() => onChangeScope('all')}
                    className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-ink-950"
                  >
                    Show All {dataset.items.length} Leads
                  </button>
                )}
                {(anyFilterActive || query) && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      onChangeTierFilter('all');
                      onChangeSourceFilter('all');
                      onChangeEntityFilter(null);
                      onClearRecordIdFilter();
                    }}
                    className="rounded-full border border-ink-700 bg-ink-950 px-3 py-1 text-xs text-ink-200 hover:border-ink-500"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            groups.map((grp) => {
              const collapsed = collapsedGroups.has(grp.key);
              const allChecked = grp.items.every((it) => checkedIds.has(it.nodeId));
              return (
                <section key={grp.key} className="space-y-0.5">
                  {groupBy !== 'flat' && (
                    <div className="flex items-center justify-between gap-2 px-2 py-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => toggleGroupChecked(grp.items)}
                          aria-label={`Select all in ${grp.label}`}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-ink-700 bg-ink-950 accent-accent"
                        />
                        <button
                          type="button"
                          onClick={() => toggleGroupCollapsed(grp.key)}
                          className="flex min-w-0 items-center gap-1.5 text-left"
                        >
                          <ChevronRight
                            className={`h-3.5 w-3.5 shrink-0 text-ink-500 transition-transform ${
                              collapsed ? '' : 'rotate-90'
                            }`}
                          />
                          {grp.dotClass && (
                            <span className={`h-2 w-2 shrink-0 rounded-full ${grp.dotClass}`} />
                          )}
                          <span className="truncate text-xs font-semibold text-ink-200">
                            {grp.label}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-ink-500">
                            · {grp.meta}
                          </span>
                        </button>
                      </div>
                      {grp.entity && trail[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            onBranchSearch(grp.entity!.name, trail[0].lens, {
                              parentStepId: trail[0].id,
                              spawnedFromLabel: grp.entity!.name,
                            })
                          }
                          title={`Branch investigation on ${grp.entity.name}`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ink-800 bg-ink-950 px-2 py-0.5 font-mono text-[10px] text-ink-400 transition hover:border-accent/50 hover:text-accent"
                        >
                          <GitBranch className="h-2.5 w-2.5" />
                          Branch
                        </button>
                      )}
                    </div>
                  )}
                  {!collapsed && <div className="space-y-0.5">{grp.items.map(renderRow)}</div>}
                </section>
              );
            })
          )}
        </div>

        {/* Shared Inline Detail Split (Only renders when a row is clicked) */}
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
              onSelectEntityFilter={(ent) => onChangeEntityFilter(ent)}
              onClose={() => onSelectItemNodeId(null)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
