'use client';

import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
} from 'lucide-react';
import { sanitizeExternalUrl } from '@/lib/security';
import { WaybackUrlLookupResult } from '@/types/search';

const clientWaybackCache = new Map<
  string,
  WaybackUrlLookupResult & { cached?: boolean }
>();

function shouldHideWaybackCheck(rawUrl: string): string {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host === 'web.archive.org' || host === 'archive.org') {
      return '';
    }
    return safe;
  } catch {
    return '';
  }
}

export function WaybackCheckButton({
  url,
  compact = false,
}: {
  url: string;
  compact?: boolean;
}) {
  const safeUrl = shouldHideWaybackCheck(url);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<WaybackUrlLookupResult | null>(() =>
    safeUrl ? (clientWaybackCache.get(safeUrl) ?? null) : null,
  );

  if (!safeUrl) return null;

  const handleCheck = async () => {
    if (result && !errorMsg) {
      setExpanded((prev) => !prev);
      return;
    }

    const cached = clientWaybackCache.get(safeUrl);
    if (cached) {
      setResult(cached);
      setExpanded(true);
      setErrorMsg('');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/wayback?url=${encodeURIComponent(safeUrl)}`,
      );
      const data = (await res.json()) as WaybackUrlLookupResult & {
        error?: string;
        cached?: boolean;
      };
      if (!res.ok) {
        throw new Error(data.error || `Wayback check failed (${res.status})`);
      }
      clientWaybackCache.set(safeUrl, data);
      setResult(data);
      setExpanded(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to check Wayback CDX',
      );
      setExpanded(true);
    } finally {
      setLoading(false);
    }
  };

  const buttonClass = compact
    ? 'inline-flex items-center gap-1 rounded-md border border-ink-line bg-ink-950 px-2 py-1 text-xs text-ink-400 transition hover:border-ink-50/50 hover:text-ink-50 disabled:opacity-60'
    : 'inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-ink-line bg-ink-950 px-3 py-2 text-xs font-medium text-ink-200 transition hover:border-ink-50/55 hover:text-ink-50 disabled:opacity-60';

  const fallbackCalendar =
    result?.calendarUrl || `https://web.archive.org/web/*/${safeUrl}`;

  return (
    <div className={compact ? 'w-full space-y-2' : 'space-y-2'}>
      <button
        type="button"
        disabled={loading}
        onClick={() => void handleCheck()}
        title="Query historical Wayback Machine snapshots for this URL on demand"
        className={buttonClass}
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-50" />
        ) : (
          <History className="h-3.5 w-3.5 text-ink-50" />
        )}
        <span>
          {loading
            ? 'Checking Wayback…'
            : result
              ? compact
                ? `Wayback (${result.snapshots.length})`
                : `Wayback Snapshots (${result.snapshots.length})`
              : compact
                ? 'Wayback'
                : 'Check Wayback'}
        </span>
        {result &&
          !loading &&
          (expanded ? (
            <ChevronUp className="h-3 w-3 text-ink-500" />
          ) : (
            <ChevronDown className="h-3 w-3 text-ink-500" />
          ))}
      </button>

      {expanded && !compact && (
        <div className="rounded-xl border border-ink-line bg-ink-950 p-3 text-xs space-y-2">
          {errorMsg ? (
            <p className="text-[11px] text-ink-50">{errorMsg}</p>
          ) : result?.message ? (
            <p className="text-[11px] text-ink-400">{result.message}</p>
          ) : null}

          {result && result.snapshots.length > 0 ? (
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                Captured Snapshots
              </p>
              <div className="grid grid-cols-1 gap-1">
                {result.snapshots.map((snap) => {
                  const snapHref = sanitizeExternalUrl(snap.archiveUrl) || '#';
                  return (
                    <a
                      key={snap.timestamp}
                      href={snapHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-lg border border-ink-line bg-ink-900 px-2.5 py-1.5 text-[11px] text-ink-200 hover:border-ink-50/50 hover:text-ink-50"
                    >
                      <span className="font-mono">
                        {snap.date || snap.timestamp}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[10px] text-ink-400">
                        <span>{snap.mimeType}</span>
                        <ArrowUpRight className="h-3 w-3 text-ink-50" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
          ) : !errorMsg && result ? (
            <p className="text-[11px] text-ink-400">
              No direct HTTP 200 snapshots returned by CDX for this exact URL.
            </p>
          ) : null}

          <a
            href={sanitizeExternalUrl(fallbackCalendar) || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-50 hover:underline"
          >
            Open Wayback Calendar
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      )}

      {expanded && compact && (
        <div className="w-full rounded-xl border border-ink-line bg-ink-950 p-2.5 text-left text-xs shadow-lg space-y-1.5">
          {errorMsg ? (
            <p className="text-[11px] text-ink-50">{errorMsg}</p>
          ) : result?.message ? (
            <p className="text-[11px] text-ink-400">{result.message}</p>
          ) : null}

          {result && result.snapshots.length > 0 ? (
            <div className="space-y-1">
              {result.snapshots.slice(0, 4).map((snap) => {
                const snapHref = sanitizeExternalUrl(snap.archiveUrl) || '#';
                return (
                  <a
                    key={snap.timestamp}
                    href={snapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded border border-ink-line bg-ink-900 px-2 py-1 text-[11px] text-ink-200 hover:border-ink-50/50 hover:text-ink-50"
                  >
                    <span className="font-mono">
                      {snap.date || snap.timestamp}
                    </span>
                    <ArrowUpRight className="h-3 w-3 text-ink-50" />
                  </a>
                );
              })}
            </div>
          ) : !errorMsg && result ? (
            <p className="text-[11px] text-ink-400">
              No CDX 200 captures for exact URL.
            </p>
          ) : null}

          <a
            href={sanitizeExternalUrl(fallbackCalendar) || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-50 hover:underline"
          >
            Wayback Calendar
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}
