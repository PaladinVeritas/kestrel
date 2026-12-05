'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Filter,
  Search,
  X,
} from 'lucide-react';
import {
  BridgeEntity,
  ConnectionGraph,
  SearchRecord,
  SourceId,
  SourceTier,
} from '@/types/search';
import { TIER_META } from '@/lib/sourcesMeta';
import { sanitizeExternalUrl } from '@/lib/security';
import { extractYear, TimelineBucket } from './TimelineStrip';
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
  onPivotSearch: (query: string) => void;
  onTogglePinRecord: (record: SearchRecord) => void;
}

const TIER_FILTERS: Array<{ id: SourceTier | 'all'; label: string }> = [
  { id: 'all', label: 'All Tiers' },
  { id: 'primary', label: 'Primary Records' },
  { id: 'community', label: 'Community & Forums' },
  { id: 'archive', label: 'Rare Archives' },
  { id: 'scholarship', label: 'Hidden Scholarship' },
  { id: 'open_web', label: 'Deep / Fringe Web' },
];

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
  onPivotSearch,
  onTogglePinRecord,
}: EvidenceListProps) {
  const [localQuery, setLocalQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
    yearFilter,
    localQuery,
  ]);

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded-xl border border-ink-line bg-ink-900 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {TIER_FILTERS.map((tf) => {
              const active = tierFilter === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => onChangeTierFilter(tf.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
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

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-500" />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter inside results..."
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
        </div>

        {(sourceFilter !== 'all' || entityFilter || yearFilter) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-ink-line pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1 text-ink-500">
              <Filter className="h-3 w-3" /> Active filters:
            </span>
            {sourceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeSourceFilter('all')}
                className="inline-flex items-center gap-1 rounded-md border border-ink-200/40 bg-ink-200/10 px-2 py-0.5 text-ink-200 hover:bg-ink-200/20"
              >
                Source: {sourceFilter}
                <X className="h-3 w-3" />
              </button>
            )}
            {entityFilter && (
              <button
                type="button"
                onClick={onClearEntityFilter}
                className="inline-flex items-center gap-1 rounded-md border border-ink-50/40 bg-ink-50/10 px-2 py-0.5 text-ink-50 hover:bg-ink-50/20"
              >
                Bridge: {entityFilter.name}
                <X className="h-3 w-3" />
              </button>
            )}
            {yearFilter && (
              <button
                type="button"
                onClick={onClearYearFilter}
                className="inline-flex items-center gap-1 rounded-md border border-ink-300/40 bg-ink-300/10 px-2 py-0.5 text-ink-200 hover:bg-ink-300/20"
              >
                Era: {yearFilter.label}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Results Feed */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-ink-line bg-ink-900 p-8 text-center">
          <p className="text-sm font-medium text-ink-300">
            No retrieved records match the current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              onChangeTierFilter('all');
              onChangeSourceFilter('all');
              onClearEntityFilter();
              onClearYearFilter();
              setLocalQuery('');
            }}
            className="mt-3 rounded-lg border border-ink-line bg-ink-950 px-3 py-1.5 text-xs text-ink-50 hover:border-ink-50/60"
          >
            Reset Evidence Filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ rec, globalIndex }) => {
            const tierMeta = TIER_META[rec.tier];
            const isHighlighted = highlightedRecordIndex === globalIndex;
            const isPinned = pinnedIds.has(rec.id);
            const matchedEntities = recordEntitiesMap.get(rec.id) ?? [];

            return (
              <article
                key={rec.id}
                id={`record-${globalIndex}`}
                className={`rounded-xl border bg-ink-900 p-4 transition ${
                  isHighlighted
                    ? 'border-ink-50 ring-1 ring-ink-50/40'
                    : 'border-ink-line hover:border-ink-700'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded border border-ink-50/40 bg-ink-50/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-50">
                      [{globalIndex}]
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${tierMeta.badgeClass}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${tierMeta.dotClass}`}
                      />
                      {tierMeta.label}
                    </span>
                    <span className="font-medium text-ink-300">
                      {rec.sourceName}
                    </span>
                    {rec.matchReasons?.some((r) => EXACT_MATCH_REASONS.has(r)) && (
                      <span className="rounded border border-ink-200/35 bg-ink-200/10 px-1.5 py-0.5 font-mono text-[10px] text-ink-200">
                        Exact
                      </span>
                    )}
                    {rec.date && (
                      <span className="font-mono text-[11px] text-ink-500">
                        · {rec.date}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCitation(rec)}
                      title="Copy formatted citation"
                      className="inline-flex items-center gap-1 rounded-md border border-ink-line bg-ink-950 px-2 py-1 text-xs text-ink-400 transition hover:border-ink-600 hover:text-ink-200"
                    >
                      {copiedId === rec.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-ink-200" />
                          <span className="text-ink-200">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Cite</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onTogglePinRecord(rec)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition ${
                        isPinned
                          ? 'border-ink-50/60 bg-ink-50/20 text-ink-50'
                          : 'border-ink-line bg-ink-950 text-ink-400 hover:border-ink-600 hover:text-ink-200'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      {isPinned ? 'Pinned' : 'Pin'}
                    </button>
                  </div>
                </div>

                <a
                  href={sanitizeExternalUrl(rec.url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group mt-2 inline-flex items-start gap-1.5 text-base font-semibold text-ink-100 hover:text-ink-50"
                >
                  <span>{rec.title}</span>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-ink-500 group-hover:text-ink-50" />
                </a>

                {rec.authors.length > 0 && (
                  <p className="mt-1 text-xs text-ink-400">
                    By {rec.authors.join(', ')}
                  </p>
                )}

                <p className="mt-2 text-sm leading-relaxed text-ink-300">
                  {rec.snippet}
                </p>

                {/* Bridge Entity & Tag Chips */}
                {(matchedEntities.length > 0 || rec.tags.length > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {matchedEntities.slice(0, 5).map((ent) => (
                      <div
                        key={ent.id}
                        className="inline-flex items-center overflow-hidden rounded-md border border-ink-50/35 bg-ink-50/10 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectEntityFilter(ent)}
                          title="Filter evidence by this Bridge Entity"
                          className="px-2 py-0.5 font-medium text-ink-50 hover:bg-ink-50/20"
                        >
                          {ent.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPivotSearch(ent.name)}
                          title={`Follow rabbit hole: ${ent.name}`}
                          className="border-l border-ink-50/25 px-1.5 py-0.5 text-ink-50 hover:bg-ink-50/25"
                        >
                          <Compass className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {rec.tags.slice(0, 4).map((tag, i) => (
                      <span
                        key={`${tag}-${i}`}
                        className="rounded-md border border-ink-line bg-ink-950 px-2 py-0.5 text-[11px] text-ink-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 border-t border-ink-line/60 pt-2.5">
                  <WaybackCheckButton url={rec.url} compact />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
