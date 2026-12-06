'use client';

import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import { SearchRecord } from '@/types/search';

export interface TimelineBucket {
  label: string;
  years: string[];
  count: number;
}

interface TimelineStripProps {
  records: SearchRecord[];
  onSelectBucket: (bucket: TimelineBucket) => void;
  /** Tighter rendering inside the Leads panel's Filters drawer. */
  compact?: boolean;
}

// Shared with EvidenceList so a clicked timeline bucket filters the same records.
export function extractYear(dateStr?: string): number | null {
  if (!dateStr) return null;
  const match = dateStr.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
  return match ? Number(match[1]) : null;
}

/** Year (or decade) buckets for the records; empty when too few are dated. */
export function timelineBuckets(records: SearchRecord[]): TimelineBucket[] {
  const yearCounts = new Map<number, number>();
  let totalDated = 0;

  for (const rec of records) {
    const y = extractYear(rec.date);
    if (y !== null) {
      totalDated += 1;
      yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1);
    }
  }

  if (totalDated < 3 || yearCounts.size < 2) {
    return [];
  }

  const sortedYears = Array.from(yearCounts.keys()).sort((a, b) => a - b);

  // Group into decades when spanning > 12 distinct years so the bar stays calm
  if (sortedYears.length > 12) {
    const decadeMap = new Map<number, { years: string[]; count: number }>();
    for (const y of sortedYears) {
      const dec = Math.floor(y / 10) * 10;
      if (!decadeMap.has(dec)) {
        decadeMap.set(dec, { years: [], count: 0 });
      }
      const entry = decadeMap.get(dec)!;
      entry.years.push(String(y));
      entry.count += yearCounts.get(y) ?? 0;
    }
    return Array.from(decadeMap.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, 14)
      .map(([dec, info]) => ({
        label: `${dec}s`,
        years: info.years,
        count: info.count,
      }));
  }

  return sortedYears.map((y) => ({
    label: String(y),
    years: [String(y)],
    count: yearCounts.get(y) ?? 0,
  }));
}

export const hasTimelineBuckets = (records: SearchRecord[]) => timelineBuckets(records).length > 0;

export function TimelineStrip({
  records,
  onSelectBucket,
  compact = false,
}: TimelineStripProps) {
  const buckets = useMemo(() => timelineBuckets(records), [records]);

  if (buckets.length === 0) {
    return null;
  }

  const maxCount = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <div
      className={
        compact
          ? 'rounded-lg border border-ink-line bg-ink-950 px-2.5 py-2'
          : 'rounded-xl border border-ink-line bg-ink-900 px-4 py-3.5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} text-ink-50`} />
          <h3
            className={`font-semibold uppercase tracking-wider text-ink-50 ${
              compact ? 'text-[10px]' : 'text-xs'
            }`}
          >
            {compact ? 'Era' : 'Archival Chronology'}
          </h3>
          <span className="font-mono text-[10px] text-ink-500">
            {buckets[0].label} — {buckets[buckets.length - 1].label}
          </span>
        </div>
        {!compact && (
          <span className="text-[11px] text-ink-500">
            Click any marker to filter evidence by date
          </span>
        )}
      </div>

      <div className={`overflow-x-auto pb-1 ${compact ? 'mt-2' : 'mt-4'}`}>
        <div className={`flex ${compact ? 'min-w-[320px]' : 'min-w-[420px] px-2'}`}>
          {buckets.map((bucket, i) => {
            const sizePx = (compact ? 8 : 10) + Math.round((bucket.count / maxCount) * (compact ? 6 : 8));
            const first = i === 0;
            const last = i === buckets.length - 1;
            return (
              <button
                key={bucket.label}
                type="button"
                onClick={() => onSelectBucket(bucket)}
                title={`${bucket.label}: ${bucket.count} record${
                  bucket.count === 1 ? '' : 's'
                }`}
                className="group flex min-w-0 flex-1 flex-col items-center gap-1 focus:outline-none"
              >
                <span className="font-mono text-[10px] leading-none text-ink-400 group-hover:text-ink-50">
                  {bucket.count}
                </span>
                {/* Dot track: the axis segment lives only here, so it never crosses the counts. */}
                <span
                  className={`relative flex w-full items-center justify-center ${compact ? 'h-4' : 'h-5'}`}
                >
                  <span
                    className={`pointer-events-none absolute top-1/2 h-px -translate-y-1/2 bg-ink-600 ${
                      first ? 'left-1/2' : 'left-0'
                    } ${last ? 'right-1/2' : 'right-0'}`}
                  />
                  <span
                    style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
                    className="relative rounded-full border border-ink-50 bg-ink-950 transition group-hover:scale-125 group-hover:bg-ink-50"
                  />
                </span>
                <span
                  className={`font-mono leading-none text-ink-200 group-hover:text-ink-50 ${
                    compact ? 'text-[10px]' : 'text-[11px]'
                  }`}
                >
                  {bucket.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
