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
}

// Shared with EvidenceList so a clicked timeline bucket filters the same records.
export function extractYear(dateStr?: string): number | null {
  if (!dateStr) return null;
  const match = dateStr.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
  return match ? Number(match[1]) : null;
}

export function TimelineStrip({
  records,
  onSelectBucket,
}: TimelineStripProps) {
  const buckets = useMemo<TimelineBucket[]>(() => {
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
  }, [records]);

  if (buckets.length === 0) {
    return null;
  }

  const maxCount = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <div className="rounded-xl border border-hairline bg-slatecard px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-amberlink" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Archival Chronology
          </h3>
          <span className="font-mono text-[10px] text-zinc-500">
            {buckets[0].label} — {buckets[buckets.length - 1].label}
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">
          Click any marker to filter evidence by date
        </span>
      </div>

      <div className="relative mt-4 overflow-x-auto pb-1">
        <div className="relative flex min-w-[420px] items-center justify-between px-4 pt-4 pb-1">
          {/* Horizontal axis */}
          <div className="pointer-events-none absolute left-6 right-6 top-[27px] h-px bg-gradient-to-r from-hairline via-amberlink/40 to-hairline" />

          {buckets.map((bucket) => {
            const sizePx = 10 + Math.round((bucket.count / maxCount) * 8);
            return (
              <button
                key={bucket.label}
                type="button"
                onClick={() => onSelectBucket(bucket)}
                title={`${bucket.label}: ${bucket.count} record${
                  bucket.count === 1 ? '' : 's'
                }`}
                className="group relative z-10 flex flex-col items-center gap-1.5 px-1 focus:outline-none"
              >
                <span className="font-mono text-[10px] text-zinc-400 group-hover:text-amber-200">
                  {bucket.count}
                </span>
                <span
                  style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
                  className="rounded-full border border-amberlink/80 bg-obsidian shadow-[0_0_10px_rgba(217,155,56,0.35)] transition group-hover:scale-125 group-hover:bg-amberlink"
                />
                <span className="font-mono text-[11px] text-zinc-300 group-hover:text-amberlink">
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
