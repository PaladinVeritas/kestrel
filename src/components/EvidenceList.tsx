'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Filter,
  PlayCircle,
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
      <div className="rounded-xl border border-hairline bg-slatecard p-3.5 space-y-3">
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
                      ? 'border-amberlink/60 bg-amberlink/15 text-amber-200'
                      : 'border-hairline bg-obsidian text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter inside results..."
              className="w-full rounded-lg border border-hairline bg-obsidian py-1.5 pl-8 pr-7 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-amberlink/60 focus:outline-none"
            />
            {localQuery && (
              <button
                type="button"
                onClick={() => setLocalQuery('')}
                className="absolute right-2 top-1.5 text-zinc-500 hover:text-zinc-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {(sourceFilter !== 'all' || entityFilter || yearFilter) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1 text-zinc-500">
              <Filter className="h-3 w-3" /> Active filters:
            </span>
            {sourceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onChangeSourceFilter('all')}
                className="inline-flex items-center gap-1 rounded-md border border-tealrecord/40 bg-tealrecord/10 px-2 py-0.5 text-tealrecord hover:bg-tealrecord/20"
              >
                Source: {sourceFilter}
                <X className="h-3 w-3" />
              </button>
            )}
            {entityFilter && (
              <button
                type="button"
                onClick={onClearEntityFilter}
                className="inline-flex items-center gap-1 rounded-md border border-amberlink/40 bg-amberlink/10 px-2 py-0.5 text-amber-200 hover:bg-amberlink/20"
              >
                Bridge: {entityFilter.name}
                <X className="h-3 w-3" />
              </button>
            )}
            {yearFilter && (
              <button
                type="button"
                onClick={onClearYearFilter}
                className="inline-flex items-center gap-1 rounded-md border border-violetarchive/40 bg-violetarchive/10 px-2 py-0.5 text-violet-200 hover:bg-violetarchive/20"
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
        <div className="rounded-xl border border-hairline bg-slatecard p-8 text-center">
          <p className="text-sm font-medium text-zinc-300">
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
            className="mt-3 rounded-lg border border-hairline bg-obsidian px-3 py-1.5 text-xs text-amberlink hover:border-amberlink/60"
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
                className={`rounded-xl border bg-slatecard p-4 transition ${
                  isHighlighted
                    ? 'border-amberlink ring-1 ring-amberlink/40'
                    : 'border-hairline hover:border-zinc-700'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded border border-amberlink/40 bg-amberlink/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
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
                    <span className="font-medium text-zinc-300">
                      {rec.sourceName}
                    </span>
                    {typeof rec.relevanceScore === 'number' &&
                      rec.relevanceScore >= 60 && (
                        <span className="rounded border border-tealrecord/35 bg-tealrecord/10 px-1.5 py-0.5 font-mono text-[10px] text-tealrecord">
                          Exact · {rec.relevanceScore}%
                        </span>
                      )}
                    {rec.date && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        · {rec.date}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCitation(rec)}
                      title="Copy formatted citation"
                      className="inline-flex items-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1 text-xs text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
                    >
                      {copiedId === rec.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-tealrecord" />
                          <span className="text-tealrecord">Copied</span>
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
                          ? 'border-amberlink/60 bg-amberlink/20 text-amber-200'
                          : 'border-hairline bg-obsidian text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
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
                  className="group mt-2 inline-flex items-start gap-1.5 text-base font-semibold text-zinc-100 hover:text-amber-200"
                >
                  {rec.sourceId === 'youtube' && (
                    <PlayCircle className="mt-1 h-4 w-4 shrink-0 text-amberlink" />
                  )}
                  <span>{rec.title}</span>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-zinc-500 group-hover:text-amberlink" />
                </a>

                {rec.authors.length > 0 && (
                  <p className="mt-1 text-xs text-zinc-400">
                    By {rec.authors.join(', ')}
                  </p>
                )}

                <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                  {rec.snippet}
                </p>

                {/* Bridge Entity & Tag Chips */}
                {(matchedEntities.length > 0 || rec.tags.length > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {matchedEntities.slice(0, 5).map((ent) => (
                      <div
                        key={ent.id}
                        className="inline-flex items-center overflow-hidden rounded-md border border-amberlink/35 bg-amberlink/10 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectEntityFilter(ent)}
                          title="Filter evidence by this Bridge Entity"
                          className="px-2 py-0.5 font-medium text-amber-200 hover:bg-amberlink/20"
                        >
                          {ent.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPivotSearch(ent.name)}
                          title={`Follow rabbit hole: ${ent.name}`}
                          className="border-l border-amberlink/25 px-1.5 py-0.5 text-amberlink hover:bg-amberlink/25"
                        >
                          <Compass className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {rec.tags.slice(0, 4).map((tag, i) => (
                      <span
                        key={`${tag}-${i}`}
                        className="rounded-md border border-hairline bg-obsidian px-2 py-0.5 text-[11px] text-zinc-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 border-t border-hairline/60 pt-2.5">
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
