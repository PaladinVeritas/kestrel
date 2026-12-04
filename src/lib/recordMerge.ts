import { foldDiacritics } from '@/lib/osintDetect';
import { filterAndScoreRecords } from '@/lib/relevance';
import { ALL_SOURCES } from '@/lib/sourcesMeta';
import {
  SearchLens,
  SearchRecord,
  SourceId,
  SourceStatus,
  SourceTier,
} from '@/types/search';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref_src',
  'ref_url',
  'si',
  'igshid',
  'feature',
  'share',
  'spm',
  'ved',
  'usg',
]);

const TIER_AUTHORITY: Record<SourceTier, number> = {
  primary: 4,
  archive: 3,
  scholarship: 3,
  community: 2,
  open_web: 1,
};

function normalizeCanonicalHost(rawHost: string): string {
  let host = rawHost
    .toLowerCase()
    .replace(/^(?:www\.|m\.|mobile\.|amp\.)+/, '');
  if (
    host === 'old.reddit.com' ||
    host === 'np.reddit.com' ||
    host === 'new.reddit.com' ||
    host === 'i.reddit.com'
  ) {
    host = 'reddit.com';
  } else if (host === 'twitter.com') {
    host = 'x.com';
  } else if (/^([a-z]{2,3})\.m\.wikipedia\.org$/.test(host)) {
    host = host.replace('.m.wikipedia.org', '.wikipedia.org');
  }
  return host;
}

/**
 * Produces a canonical dedup URL key by normalizing mirror/mobile hosts,
 * shortening youtu.be links, removing tracking params, and sorting query keys.
 */
export function normalizeUrlForDedup(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    let host = normalizeCanonicalHost(parsed.hostname);
    let pathname = parsed.pathname.replace(/\/amp\/?$/i, '').replace(/\/+$/, '');
    const isXHost = host === 'x.com';
    const isYouTubeHost = host === 'youtube.com' || host === 'youtu.be';

    const keptParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      const lowerKey = k.toLowerCase();
      if (lowerKey.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lowerKey)) {
        continue;
      }
      if (isXHost && (lowerKey === 's' || lowerKey === 't')) {
        continue;
      }
      if (isYouTubeHost && lowerKey === 't') {
        continue;
      }
      keptParams.append(k, v);
    }

    if (host === 'youtu.be') {
      const videoId = pathname.replace(/^\/+/, '').split('/')[0];
      if (videoId) {
        host = 'youtube.com';
        pathname = '/watch';
        keptParams.set('v', videoId);
      }
    }

    const entries = Array.from(keptParams.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const searchStr =
      entries.length > 0 ? `?${new URLSearchParams(entries).toString()}` : '';

    return `${host}${pathname}${searchStr}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function getRawDedupPriority(r: SearchRecord): number {
  const exact = Number(r.metadata?.osintExact);
  const exactScore = exact === 1 ? 10_000 : exact === 2 ? 5_000 : 0;
  const tierScore = (TIER_AUTHORITY[r.tier] ?? 1) * 100;
  const specializedBoost =
    r.sourceId !== 'free_web' && r.sourceId !== 'google_news' ? 50 : 0;
  const snippetBoost = Math.min(49, Math.floor((r.snippet?.length ?? 0) / 10));
  return exactScore + tierScore + specializedBoost + snippetBoost;
}

/**
 * Deduplicates raw records by canonical URL while retaining whichever record
 * carries higher OSINT confidence, primary/archive tier authority, or detail.
 */
export function deduplicateRawRecordsKeepingBest(
  rawRecords: SearchRecord[],
): SearchRecord[] {
  const bestIndexByUrl = new Map<string, number>();
  const deduped: SearchRecord[] = [];

  for (const r of rawRecords) {
    const key = normalizeUrlForDedup(r.url);
    const existingIdx = bestIndexByUrl.get(key);
    if (existingIdx === undefined) {
      bestIndexByUrl.set(key, deduped.length);
      deduped.push(r);
    } else if (getRawDedupPriority(r) > getRawDedupPriority(deduped[existingIdx])) {
      deduped[existingIdx] = r;
    }
  }

  return deduped;
}

function getCanonicalHostTitleKey(record: SearchRecord): string | null {
  let host = '';
  let scope = '';
  try {
    const parsed = new URL(record.url);
    host = normalizeCanonicalHost(parsed.hostname);
    if (host === 'reddit.com') {
      const subMatch = parsed.pathname.match(/^\/r\/[^/]+/i);
      if (subMatch) scope = subMatch[0].toLowerCase();
    }
  } catch {
    return null;
  }
  if (!host) return null;

  const normTitle = foldDiacritics(record.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (normTitle.length < 18) return null;

  return `${host}${scope}|${normTitle}`;
}

export function selectBalancedPrecisionRecords(
  records: SearchRecord[],
  maxTotal = 80,
): SearchRecord[] {
  const compareAuthority = (a: SearchRecord, b: SearchRecord): number => {
    const scoreDiff = (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
    if (Math.abs(scoreDiff) > 2) {
      return scoreDiff;
    }
    const tierDiff = TIER_AUTHORITY[b.tier] - TIER_AUTHORITY[a.tier];
    if (tierDiff !== 0) return tierDiff;
    if (scoreDiff !== 0) return scoreDiff;
    const datedDiff = (b.date ? 1 : 0) - (a.date ? 1 : 0);
    if (datedDiff !== 0) return datedDiff;
    return (b.snippet?.length ?? 0) - (a.snippet?.length ?? 0);
  };

  // Deduplicate same canonical URL and near-identical same-host titles globally, keeping highest-authority/scored copy
  const sortedGlobal = [...records].sort(compareAuthority);
  const dedupedPool: SearchRecord[] = [];
  const poolUrls = new Set<string>();
  const poolHostTitles = new Set<string>();

  for (const rec of sortedGlobal) {
    const urlKey = normalizeUrlForDedup(rec.url);
    if (poolUrls.has(urlKey)) continue;
    const titleKey = getCanonicalHostTitleKey(rec);
    if (titleKey && poolHostTitles.has(titleKey)) continue;
    poolUrls.add(urlKey);
    if (titleKey) poolHostTitles.add(titleKey);
    dedupedPool.push(rec);
  }

  const grouped = new Map<SourceId, SearchRecord[]>();
  for (const rec of dedupedPool) {
    if (!grouped.has(rec.sourceId)) grouped.set(rec.sourceId, []);
    grouped.get(rec.sourceId)!.push(rec);
  }

  for (const list of grouped.values()) {
    list.sort(compareAuthority);
  }

  const selected: SearchRecord[] = [];
  const queues = Array.from(grouped.values()).map((arr) => [...arr]);

  let addedInPass = true;
  while (selected.length < maxTotal && addedInPass) {
    addedInPass = false;
    for (const queue of queues) {
      if (selected.length >= maxTotal) break;
      const next = queue.shift();
      if (next) {
        selected.push(next);
        addedInPass = true;
      }
    }
  }

  // Keep highest-precision records near the top while honoring tier authority within bands
  selected.sort((a, b) => {
    const bandA = Math.floor((a.relevanceScore ?? 0) / 12);
    const bandB = Math.floor((b.relevanceScore ?? 0) / 12);
    if (bandB !== bandA) return bandB - bandA;
    return compareAuthority(a, b);
  });

  return selected;
}

/**
 * Pure isomorphic post-processor shared by server federated sweeps and
 * browser+server hybrid merges: deduplicates URLs, runs relevance scoring,
 * balances multi-source caps, updates per-source counts, and sorts statuses.
 */
export function finalizeMergedRecords(options: {
  rawRecords: SearchRecord[];
  sourceStatuses: SourceStatus[];
  originalPrompt: string;
  lens: SearchLens;
  rawCountBySource?: Map<SourceId, number>;
  cachedSourceIds?: Set<SourceId>;
  maxTotal?: number;
}): {
  records: SearchRecord[];
  sourceStatuses: SourceStatus[];
  filteredOutCount: number;
  precisionNote?: string;
} {
  const {
    rawRecords,
    originalPrompt,
    lens,
    cachedSourceIds = new Set<SourceId>(),
    maxTotal = 80,
  } = options;

  const computedRawCountBySource = new Map<SourceId, number>();

  for (const r of rawRecords) {
    computedRawCountBySource.set(
      r.sourceId,
      (computedRawCountBySource.get(r.sourceId) ?? 0) + 1,
    );
  }
  const dedupedRaw = deduplicateRawRecordsKeepingBest(rawRecords);

  const rawCountMap = options.rawCountBySource ?? computedRawCountBySource;

  const {
    records: preciseRecords,
    filteredOutCount,
    precisionNote,
  } = filterAndScoreRecords(dedupedRaw, originalPrompt, lens);

  const selectedRecords = selectBalancedPrecisionRecords(preciseRecords, maxTotal);

  const keptCountBySource = new Map<SourceId, number>();
  for (const r of selectedRecords) {
    keptCountBySource.set(
      r.sourceId,
      (keptCountBySource.get(r.sourceId) ?? 0) + 1,
    );
  }

  const nextStatuses = options.sourceStatuses.map((orig) => {
    const st: SourceStatus = { ...orig };
    if (st.status === 'skipped' || st.status === 'error') {
      return st;
    }
    const rawCount = rawCountMap.get(st.sourceId) ?? st.count;
    const keptCount = keptCountBySource.get(st.sourceId) ?? 0;
    st.count = keptCount;
    st.status = keptCount > 0 ? 'ok' : 'empty';
    const isCached = Boolean(st.cached) || cachedSourceIds.has(st.sourceId);
    const ownLabel = st.executionOrigin === 'browser' || st.executionOrigin === 'relay';
    if (rawCount > 0 && keptCount < rawCount) {
      const originTag = ownLabel && !isCached ? st.executionOrigin : '';
      const note = st.note ? ` · ${st.note}` : '';
      const qualifiers = [originTag, isCached ? 'cached' : '']
        .filter(Boolean)
        .join(', ');
      st.message = `${keptCount} precise (${rawCount - keptCount} off-topic filtered${
        qualifiers ? `, ${qualifiers}` : ''
      })${note}`;
    } else if (isCached && !ownLabel) {
      st.message = 'Cached';
    }
    return st;
  });

  const orderMap = new Map(ALL_SOURCES.map((s, i) => [s.id, i]));
  nextStatuses.sort(
    (a, b) => (orderMap.get(a.sourceId) ?? 99) - (orderMap.get(b.sourceId) ?? 99),
  );

  return {
    records: selectedRecords,
    sourceStatuses: nextStatuses,
    filteredOutCount,
    precisionNote,
  };
}
