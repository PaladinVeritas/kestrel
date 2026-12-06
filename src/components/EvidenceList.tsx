'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  GripVertical,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BridgeEntity,
  ConnectionGraph,
  SearchRecord,
  SourceId,
  SourceTier,
} from '@/types/search';
import { ALL_SOURCES, TIER_META } from '@/lib/sourcesMeta';
import { sanitizeExternalUrl } from '@/lib/security';
import { extractYear, hasTimelineBuckets, TimelineBucket, TimelineStrip } from './TimelineStrip';
import { WaybackCheckButton } from './WaybackCheckButton';
import { copyCitation } from '@/lib/citation';

// Reasons set by the precision gate (relevance.ts) for whole-name/phrase/handle matches.
const EXACT_MATCH_REASONS = new Set([
  'proximity',
  'person:full-name',
  'handle:exact',
  'osint:verified-target',
  'operator:exact-phrase',
]);

interface EvidenceListProps {
  records: SearchRecord[];
  graph: ConnectionGraph;
  tierFilter: SourceTier | 'all';
  sourceFilter: SourceId | 'all';
  entityFilter: BridgeEntity | null;
  yearFilter: TimelineBucket | null;
  highlightedRecordIndex: number | null;
  pinnedIds: Set<string>;
  onChangeTierFilter: (tier: SourceTier | 'all') => void;
  onChangeSourceFilter: (sourceId: SourceId | 'all') => void;
  onSelectEntityFilter: (entity: BridgeEntity) => void;
  onClearEntityFilter: () => void;
  onClearYearFilter: () => void;
  /** Era chosen in the Filters drawer's chronology. */
  onSelectYearBucket?: (bucket: TimelineBucket) => void;
  onPivotSearch: (query: string) => void;
  onTogglePinRecord: (record: SearchRecord) => void;
  isPlaced: (record: SearchRecord) => boolean;
  onTogglePlace: (record: SearchRecord) => void;
  /** Sets the drag payload so the lead can be dropped onto the board. */
  onDragLead: (record: SearchRecord, e: React.DragEvent) => void;
  /** Place the source's best unplaced leads on the board, clear of each other. */
  onPlaceTopFromSource?: (sourceId: SourceId, count: number) => void;
  /** Leads carrying a shared identifier (Orbit "Worth pulling" chip). */
  recordIdFilter?: { label: string; ids: Set<string> } | null;
  onClearRecordIdFilter?: () => void;
}

const TIER_FILTERS: Array<{ id: SourceTier | 'all'; label: string }> = [
  { id: 'all', label: 'All Tiers' },
  { id: 'primary', label: 'Primary Records' },
  { id: 'community', label: 'Community & Forums' },
  { id: 'archive', label: 'Rare Archives' },
  { id: 'scholarship', label: 'Hidden Scholarship' },
  { id: 'open_web', label: 'Deep / Fringe Web' },
];

// Grouped view order: strongest provenance first.
const TIER_ORDER: SourceTier[] = ['primary', 'scholarship', 'archive', 'community', 'open_web'];
const TIER_GROUP_LABEL: Record<SourceTier, string> = {
  primary: 'Primary Records',
  scholarship: 'Hidden Scholarship',
  archive: 'Rare Archives',
  community: 'Community & Forums',
  open_web: 'Deep / Fringe Web',
};

export function EvidenceList({
  records,
  graph,
  tierFilter,
  sourceFilter,
  entityFilter,
  yearFilter,
  highlightedRecordIndex,
  pinnedIds,
  onChangeTierFilter,
  onChangeSourceFilter,
  onSelectEntityFilter,
  onClearEntityFilter,
  onClearYearFilter,
  onSelectYearBucket,
  onPivotSearch,
  onTogglePinRecord,
  isPlaced,
  onTogglePlace,
  onDragLead,
  onPlaceTopFromSource,
  recordIdFilter = null,
  onClearRecordIdFilter,
}: EvidenceListProps) {
  const [localQuery, setLocalQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [collapsedTiers, setCollapsedTiers] = useState<Set<SourceTier>>(() => new Set());
  // With one source picked, tier pills are hidden, so the drawer has only the era strip.
  const canPickEra = Boolean(onSelectYearBucket);
  const hasEraStrip = useMemo(
    () => canPickEra && hasTimelineBuckets(records),
    [canPickEra, records],
  );
  const filtersAvailable = sourceFilter === 'all' || hasEraStrip;
  useEffect(() => {
    if (!filtersAvailable) setFiltersOpen(false);
  }, [filtersAvailable]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(() => new Set());

  const handleCopyCitation = async (rec: SearchRecord) => {
    if (!(await copyCitation(rec))) return;
    setCopiedId(rec.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  // Map recordId -> matching bridge entities for quick clickable chips
  const recordEntitiesMap = useMemo(() => {
    const map = new Map<string, BridgeEntity[]>();
    for (const ent of graph.entities) {
      for (const rid of ent.recordIds) {
        if (!map.has(rid)) map.set(rid, []);
        map.get(rid)!.push(ent);
      }
    }
    return map;
  }, [graph.entities]);

  // Presentation only, never a filter: a lead is "on target" if it matched
  // the subject exactly, or scores in the hop's top third or at least 40.
  // Unscored records are never hidden.
  const weakerIds = useMemo(() => {
    const scores = records
      .map((r) => r.relevanceScore)
      .filter((s): s is number => typeof s === 'number')
      .sort((a, b) => b - a);
    if (scores.length < 6) return new Set<string>();
    const cut = Math.min(40, scores[Math.floor(scores.length / 3)]);
    return new Set(
      records
        .filter(
          (r) =>
            typeof r.relevanceScore === 'number' &&
            r.relevanceScore < cut &&
            !r.matchReasons?.some((m) => EXACT_MATCH_REASONS.has(m)),
        )
        .map((r) => r.id),
    );
  }, [records]);
  const [showWeaker, setShowWeaker] = useState(false);
  // A new hop or source starts folded again.
  useEffect(() => {
    setShowWeaker(false);
  }, [records, sourceFilter]);

  const indexedRecords = useMemo(
    () => records.map((rec, idx) => ({ rec, globalIndex: idx + 1 })),
    [records],
  );

  const filtered = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    return indexedRecords.filter(({ rec }) => {
      if (tierFilter !== 'all' && rec.tier !== tierFilter) return false;
      if (sourceFilter !== 'all' && rec.sourceId !== sourceFilter) return false;
      if (entityFilter && !entityFilter.recordIds.includes(rec.id)) return false;
      if (recordIdFilter && !recordIdFilter.ids.has(rec.id)) return false;
      if (yearFilter) {
        const year = extractYear(rec.date);
        if (year === null || !yearFilter.years.includes(String(year))) return false;
      }
      if (q) {
        const haystack = [
          rec.title,
          rec.snippet,
          rec.sourceName,
          ...rec.authors,
          ...rec.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    indexedRecords,
    tierFilter,
    sourceFilter,
    entityFilter,
    recordIdFilter,
    yearFilter,
    localQuery,
  ]);

  // A typed query, a jump to a weaker lead's citation, or a filter that leaves
  // only weaker leads (a niche source) shows everything rather than a blank list.
  const highlightedIsWeaker = filtered.some(
    ({ rec, globalIndex }) => globalIndex === highlightedRecordIndex && weakerIds.has(rec.id),
  );
  const allWeaker = filtered.length > 0 && filtered.every(({ rec }) => weakerIds.has(rec.id));
  const revealWeaker =
    showWeaker || localQuery.trim() !== '' || highlightedIsWeaker || allWeaker;
  const unplacedInSource =
    sourceFilter === 'all'
      ? 0
      : records.filter((r) => r.sourceId === sourceFilter && !isPlaced(r)).length;
  const placeCount = Math.min(3, unplacedInSource);
  const weakerHidden = revealWeaker ? 0 : filtered.filter(({ rec }) => weakerIds.has(rec.id)).length;
  const shown = revealWeaker ? filtered : filtered.filter(({ rec }) => !weakerIds.has(rec.id));

  const sourceName =
    sourceFilter === 'all'
      ? ''
      : records.find((r) => r.sourceId === sourceFilter)?.sourceName ?? sourceFilter;
  const sourceTier =
    sourceFilter === 'all'
      ? null
      : (records.find((r) => r.sourceId === sourceFilter)?.tier ??
        ALL_SOURCES.find((s) => s.id === sourceFilter)?.tier ??
        null);
  const drawerFilterCount = (tierFilter !== 'all' ? 1 : 0) + (yearFilter ? 1 : 0);
  const anyFilterActive =
    sourceFilter !== 'all' ||
    tierFilter !== 'all' ||
    Boolean(entityFilter) ||
    Boolean(recordIdFilter) ||
    Boolean(yearFilter);
  const grouped =
    sourceFilter === 'all' && viewMode === 'grouped' && localQuery.trim() === '';
  const groups = grouped
    ? TIER_ORDER.map((tier) => ({
        tier,
        items: shown.filter(({ rec }) => rec.tier === tier),
      })).filter((g) => g.items.length > 0)
    : [];

  const activeFilterPillClass =
    'inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-accent transition hover:bg-accent/15';

  const renderLead = ({ rec, globalIndex }: { rec: SearchRecord; globalIndex: number }) => {
    const tierMeta = TIER_META[rec.tier];
    const isHighlighted = highlightedRecordIndex === globalIndex;
    const isPinned = pinnedIds.has(rec.id);
    const onBoard = isPlaced(rec);
    const matchedEntities = recordEntitiesMap.get(rec.id) ?? [];
    const isExpanded = expandedCardIds.has(rec.id);
    const toggleExpanded = () =>
      setExpandedCardIds((prev) => {
        const next = new Set(prev);
        if (next.has(rec.id)) next.delete(rec.id);
        else next.add(rec.id);
        return next;
      });

    return (
      <article
        key={rec.id}
        id={`record-${globalIndex}`}
        className={`group rounded-xl border bg-ink-850/90 p-3 transition ${
          isHighlighted
            ? 'border-accent ring-1 ring-accent/40'
            : 'border-ink-800 hover:border-ink-700'
        }`}
      >
        {/* Top Row: Monospace Kicker + Place Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              draggable
              onDragStart={(e) => onDragLead(rec, e)}
              title="Drag onto the board"
              className="-ml-0.5 shrink-0 cursor-grab text-ink-600 transition-colors group-hover:text-ink-400 active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
            <span
              className={`truncate font-mono text-[10px] font-semibold tracking-wide ${tierMeta.colorClass}`}
            >
              [{globalIndex}] {rec.sourceName.toUpperCase()}
              {rec.date ? ` · ${rec.date.slice(0, 10)}` : ''}
            </span>
            {rec.matchReasons?.some((r) => EXACT_MATCH_REASONS.has(r)) && (
              <span className="shrink-0 rounded-full border border-accent/35 bg-accent/10 px-1.5 py-px font-mono text-[9px] font-semibold text-accent">
                Exact
              </span>
            )}
            {weakerIds.has(rec.id) && (
              <span className="shrink-0 rounded-full border border-ink-700 px-1.5 py-px font-mono text-[9px] text-ink-500">
                Weaker
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onTogglePlace(rec)}
            draggable
            onDragStart={(e) => onDragLead(rec, e)}
            title={
              onBoard
                ? 'Take this lead off the board'
                : 'Put this lead on the board, or drag it onto the canvas'
            }
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
              onBoard
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-ink-700 bg-ink-900 text-ink-200 hover:border-accent/50 hover:text-accent'
            }`}
          >
            {onBoard ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
            {onBoard ? 'On board' : 'Place'}
          </button>
        </div>

        {/* Middle Row: 2-line Bold Title */}
        {(() => {
          const safeHref = sanitizeExternalUrl(rec.url);
          const authorTitle = rec.authors.length > 0 ? `By ${rec.authors.join(', ')}` : undefined;
          return safeHref ? (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              title={authorTitle}
              className="mt-1.5 line-clamp-2 block text-[12.5px] font-semibold leading-snug text-ink-100 hover:text-white"
            >
              {rec.title}
              <ArrowUpRight className="ml-1 inline h-3 w-3 text-ink-500 group-hover:text-ink-200" />
            </a>
          ) : (
            <span
              title={authorTitle}
              className="mt-1.5 line-clamp-2 block text-[12.5px] font-semibold leading-snug text-ink-100"
            >
              {rec.title}
            </span>
          );
        })()}

        {/* Calm Snippet & Footer Meta */}
        {rec.snippet && (
          <p className="mt-1 line-clamp-1 text-[11px] leading-relaxed text-ink-400">
            {rec.snippet}
          </p>
        )}

        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-ink-500">
          <div className="flex min-w-0 items-center gap-2 font-mono">
            <span className="truncate">
              {matchedEntities.length > 0
                ? `${matchedEntities.length} bridge${matchedEntities.length === 1 ? '' : 's'}`
                : tierMeta.label}
            </span>
            {isPinned && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-ink-200">
                <Bookmark className="h-2.5 w-2.5 fill-current" />
                Pinned
              </span>
            )}
          </div>
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={toggleExpanded}
            className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] text-ink-400 transition hover:bg-ink-800 hover:text-ink-100"
          >
            <span>Details</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Progressive Disclosure Tray (hover/focus on desktop, or pinned via Details) */}
        <div
          className={`${
            isExpanded
              ? 'flex'
              : 'hidden group-hover:flex group-focus-within:flex'
          } mt-2 flex-wrap items-center gap-1.5 border-t border-ink-800/80 pt-2`}
        >
          <button
            type="button"
            onClick={() => void handleCopyCitation(rec)}
            title={copiedId === rec.id ? 'Copied' : 'Copy formatted citation'}
            className="inline-flex items-center gap-1 rounded-md border border-ink-800 bg-ink-900 px-2 py-1 text-[10.5px] text-ink-300 transition hover:border-ink-700 hover:text-ink-50"
          >
            {copiedId === rec.id ? (
              <Check className="h-3 w-3 text-accent" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copiedId === rec.id ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePinRecord(rec)}
            title={isPinned ? 'Unpin from Case File' : 'Pin to Case File'}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] transition ${
              isPinned
                ? 'border-accent/45 bg-accent/10 text-accent'
                : 'border-ink-800 bg-ink-900 text-ink-300 hover:border-ink-700 hover:text-ink-50'
            }`}
          >
            <Bookmark className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
            <span>{isPinned ? 'Pinned' : 'Pin'}</span>
          </button>
          {matchedEntities.slice(0, 3).map((ent) => (
            <div
              key={ent.id}
              className="inline-flex items-center overflow-hidden rounded-md border border-ink-700/80 bg-ink-900 text-[10px]"
            >
              <button
                type="button"
                onClick={() => onSelectEntityFilter(ent)}
                title="Filter leads by this Bridge Entity"
                className="px-1.5 py-0.5 font-medium text-ink-200 hover:bg-ink-800 hover:text-ink-50"
              >
                {ent.name}
              </button>
              <button
                type="button"
                onClick={() => onPivotSearch(ent.name)}
                title={`Follow rabbit hole: ${ent.name}`}
                className="border-l border-ink-800 px-1 py-0.5 text-ink-400 hover:bg-ink-800 hover:text-accent"
              >
                <Compass className="h-3 w-3" />
              </button>
            </div>
          ))}
          <WaybackCheckButton url={rec.url} compact />
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-3">
      {/* Slim toolbar: search, Filters drawer toggle, Grouped/Flat */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-500" />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Search inside leads..."
              className="w-full rounded-lg border border-ink-line bg-ink-950 py-1.5 pl-8 pr-7 text-xs text-ink-200 placeholder:text-ink-500 focus:border-ink-50/60 focus:outline-none"
            />
            {localQuery && (
              <button
                type="button"
                onClick={() => setLocalQuery('')}
                className="absolute right-2 top-1.5 text-ink-500 hover:text-ink-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {filtersAvailable && (
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`relative inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-xs transition ${
                filtersOpen
                  ? 'border-ink-50/60 bg-ink-50/15 text-ink-50'
                  : 'border-ink-line bg-ink-950 text-ink-400 hover:border-ink-600 hover:text-ink-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
              {drawerFilterCount > 0 && (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-semibold text-ink-950">
                  {drawerFilterCount}
                </span>
              )}
            </button>
          )}
          {sourceFilter === 'all' && (
            <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-ink-line text-[11px]">
              {(['grouped', 'flat'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`px-2 py-1.5 capitalize transition ${
                    viewMode === mode
                      ? 'bg-ink-50/15 text-ink-50'
                      : 'bg-ink-950 text-ink-400 hover:text-ink-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>

        {anyFilterActive && (
          <div className="flex flex-wrap items-center gap-1.5">
            {sourceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeSourceFilter('all')}
                className={activeFilterPillClass}
              >
                {sourceTier && (
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${TIER_META[sourceTier].dotClass}`}
                  />
                )}
                <span className="truncate">Source: {sourceName}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            )}
            {tierFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeTierFilter('all')}
                className={activeFilterPillClass}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${TIER_META[tierFilter].dotClass}`}
                />
                <span className="truncate">{TIER_META[tierFilter].label}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            )}
            {yearFilter && (
              <button
                type="button"
                onClick={onClearYearFilter}
                className={activeFilterPillClass}
              >
                <span className="truncate">Era: {yearFilter.label}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            )}
            {entityFilter && (
              <button
                type="button"
                onClick={onClearEntityFilter}
                className={activeFilterPillClass}
              >
                <span className="truncate">Bridge: {entityFilter.name}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            )}
            {recordIdFilter && onClearRecordIdFilter && (
              <button
                type="button"
                onClick={onClearRecordIdFilter}
                className={activeFilterPillClass}
              >
                <span className="truncate">Shared: {recordIdFilter.label}</span>
                <X className="h-3 w-3 shrink-0" />
              </button>
            )}
            {sourceFilter !== 'all' && onPlaceTopFromSource && placeCount > 0 && filtered.length > 0 && (
              <button
                type="button"
                onClick={() => onPlaceTopFromSource(sourceFilter, 3)}
                title="Put this source's best unplaced leads on the board"
                className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-accent transition hover:bg-accent/20"
              >
                <Plus className="h-3 w-3" />
                Place top {placeCount}
              </button>
            )}
          </div>
        )}

        {filtersOpen && filtersAvailable && (
          <div className="space-y-2 rounded-lg border border-ink-line bg-ink-900 p-2.5">
            {sourceFilter === 'all' && (
              <div className="flex flex-wrap items-center gap-1">
                {TIER_FILTERS.map((tf) => {
                  const active = tierFilter === tf.id;
                  return (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => onChangeTierFilter(tf.id)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                        active
                          ? 'border-ink-50/60 bg-ink-50/15 text-ink-50'
                          : 'border-ink-line bg-ink-950 text-ink-400 hover:border-ink-600 hover:text-ink-200'
                      }`}
                    >
                      {tf.label}
                    </button>
                  );
                })}
              </div>
            )}
            {onSelectYearBucket && (
              <TimelineStrip compact records={records} onSelectBucket={onSelectYearBucket} />
            )}
          </div>
        )}
      </div>

      {/* Leads */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-ink-line bg-ink-900 p-6 text-center">
          <p className="text-sm font-medium text-ink-300">
            No leads match the current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              onChangeTierFilter('all');
              onChangeSourceFilter('all');
              onClearEntityFilter();
              onClearYearFilter();
              onClearRecordIdFilter?.();
              setLocalQuery('');
            }}
            className="mt-3 rounded-lg border border-ink-line bg-ink-950 px-3 py-1.5 text-xs text-ink-50 hover:border-ink-50/60"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {grouped
            ? groups.map(({ tier, items }) => {
                // A cited lead must stay reachable even inside a folded tier.
                const collapsed =
                  collapsedTiers.has(tier) &&
                  !items.some(({ globalIndex }) => globalIndex === highlightedRecordIndex);
                return (
                  <section key={tier} className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedTiers((prev) => {
                          const next = new Set(prev);
                          if (next.has(tier)) next.delete(tier);
                          else next.add(tier);
                          return next;
                        })
                      }
                      aria-expanded={!collapsed}
                      className="flex w-full items-center gap-2 px-0.5 pt-1 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-300 hover:text-ink-50"
                    >
                      <ChevronRight
                        className={`h-3 w-3 shrink-0 transition-transform ${collapsed ? '' : 'rotate-90'}`}
                      />
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TIER_META[tier].dotClass}`} />
                      {TIER_GROUP_LABEL[tier]}
                      <span className="font-mono font-normal text-ink-500">· {items.length}</span>
                    </button>
                    {!collapsed && items.map(renderLead)}
                  </section>
                );
              })
            : shown.map(renderLead)}
          {(weakerHidden > 0 || (showWeaker && weakerIds.size > 0)) && (
            <button
              type="button"
              onClick={() => setShowWeaker((v) => !v)}
              className="w-full rounded-lg border border-dashed border-ink-line bg-ink-950 px-3 py-2 text-xs text-ink-400 hover:border-ink-600 hover:text-ink-200"
            >
              {weakerHidden > 0
                ? `Show ${weakerHidden} weaker match${weakerHidden === 1 ? '' : 'es'}`
                : 'Hide weaker matches'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
