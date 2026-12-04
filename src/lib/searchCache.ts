import {
  InvestigationResponse,
  InvestigationSynthesis,
  SearchLens,
  SearchRecord,
  SourceId,
  SweepSpeedMode,
  WaybackUrlLookupResult,
} from '@/types/search';

export const CONNECTOR_TTL_MS = 15 * 60_000;
export const CONNECTOR_ARCHIVE_TTL_MS = 60 * 60_000;
export const CONNECTOR_COMMUNITY_TTL_MS = 20 * 60_000;
export const CONNECTOR_LIVE_TTL_MS = 15 * 60_000;
export const EMPTY_CONNECTOR_TTL_MS = 45_000;
export const MAX_CONNECTOR_ENTRIES = 2000;

export const SYNTHESIS_TTL_MS = 15 * 60_000;
export const MAX_SYNTHESIS_ENTRIES = 150;

export const SWEEP_TTL_MS = 15 * 60_000;
export const MAX_SWEEP_ENTRIES = 300;

export const WAYBACK_TTL_MS = 60 * 60_000;
export const MAX_WAYBACK_ENTRIES = 500;

export const CIRCUIT_COOLDOWN_MS = 120_000;

const ARCHIVE_60M_SOURCES = new Set<SourceId>([
  'wayback',
  'sec_edgar',
  'propublica',
  'courtlistener',
  'littlesis',
  'gleif',
  'documentcloud',
  'federal_register',
  'wikipedia',
  'wikisource',
  'wikidata',
  'internet_archive',
  'open_library',
  'openalex',
  'crossref',
  'orcid',
  'wiby',
]);

const COMMUNITY_20M_SOURCES = new Set<SourceId>([
  'youtube',
  'reddit',
  'hackernews',
  'stackexchange',
  'domain_osint',
  'public_handles',
]);

export function getConnectorTtlMs(sourceId: SourceId): number {
  if (ARCHIVE_60M_SOURCES.has(sourceId)) return CONNECTOR_ARCHIVE_TTL_MS;
  if (COMMUNITY_20M_SOURCES.has(sourceId)) return CONNECTOR_COMMUNITY_TTL_MS;
  return CONNECTOR_LIVE_TTL_MS;
}

export interface CachedConnectorPayload {
  records: SearchRecord[];
  skippedReason?: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface BreakerState {
  consecutiveFailures: number;
  pausedUntil: number;
  lastReason?: string;
}

interface OutboundLimitRule {
  maxPerWindow: number;
  windowMs: number;
  maxConcurrent: number;
}

interface OutboundLimitState {
  timestamps: number[];
  active: number;
}

const OUTBOUND_LIMIT_RULES: Partial<Record<SourceId, OutboundLimitRule>> = {
  wayback: { maxPerWindow: 18, windowMs: 60_000, maxConcurrent: 2 },
  sec_edgar: { maxPerWindow: 8, windowMs: 1_000, maxConcurrent: 3 },
  gdelt: { maxPerWindow: 20, windowMs: 60_000, maxConcurrent: 2 },
  littlesis: { maxPerWindow: 25, windowMs: 60_000, maxConcurrent: 3 },
  reddit: { maxPerWindow: 25, windowMs: 60_000, maxConcurrent: 2 },
  public_handles: { maxPerWindow: 30, windowMs: 60_000, maxConcurrent: 3 },
  courtlistener: { maxPerWindow: 30, windowMs: 60_000, maxConcurrent: 3 },
};

interface SearchCacheGlobalState {
  connectorCache: Map<string, CacheEntry<CachedConnectorPayload>>;
  synthesisCache: Map<string, CacheEntry<InvestigationSynthesis>>;
  sweepCache: Map<string, CacheEntry<InvestigationResponse>>;
  waybackUrlCache: Map<string, CacheEntry<WaybackUrlLookupResult>>;
  breakerState: Map<SourceId, BreakerState>;
  inFlight: Map<string, Promise<unknown>>;
  outboundLimits: Map<SourceId, OutboundLimitState>;
}

const GLOBAL_CACHE_KEY = '__darkSearchCacheState';

function getCacheState(): SearchCacheGlobalState {
  const g = globalThis as typeof globalThis & {
    [GLOBAL_CACHE_KEY]?: SearchCacheGlobalState;
  };
  if (!g[GLOBAL_CACHE_KEY]) {
    g[GLOBAL_CACHE_KEY] = {
      connectorCache: new Map(),
      synthesisCache: new Map(),
      sweepCache: new Map(),
      waybackUrlCache: new Map(),
      breakerState: new Map(),
      inFlight: new Map(),
      outboundLimits: new Map(),
    };
  } else {
    // Ensure hot-reload retains / backfills newly added maps safely
    const st = g[GLOBAL_CACHE_KEY]!;
    if (!st.sweepCache) st.sweepCache = new Map();
    if (!st.waybackUrlCache) st.waybackUrlCache = new Map();
    if (!st.inFlight) st.inFlight = new Map();
    if (!st.outboundLimits) st.outboundLimits = new Map();
  }
  return g[GLOBAL_CACHE_KEY]!;
}

function getLruEntry<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  now = Date.now(),
): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    map.delete(key);
    return null;
  }
  // Promote to MRU position
  map.delete(key);
  map.set(key, entry);
  return entry.value;
}

function setLruEntry<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
  maxEntries: number,
  now = Date.now(),
): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, { value, expiresAt: now + ttlMs });
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function normalizeCacheText(raw: string): string {
  return raw
    .trim()
    .replace(/[?!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Normalizes connector cache keys so lens switches reuse overlapping sources in <1ms.
 */
export function buildConnectorCacheKey(parts: {
  sourceId: SourceId;
  query: string;
  lens: SearchLens;
  extra?: string;
}): string {
  const normQuery = normalizeCacheText(parts.query);
  const normExtra = parts.extra ? normalizeCacheText(parts.extra) : '';
  return `${parts.sourceId}|${normQuery}|${parts.lens}|${normExtra}`;
}

export function getCachedConnectorResult(
  key: string,
  now = Date.now(),
): CachedConnectorPayload | null {
  const { connectorCache } = getCacheState();
  return getLruEntry(connectorCache, key, now);
}

export function setCachedConnectorResult(
  key: string,
  value: CachedConnectorPayload,
  now = Date.now(),
  ttlMs = CONNECTOR_TTL_MS,
): void {
  const { connectorCache } = getCacheState();
  setLruEntry(connectorCache, key, value, ttlMs, MAX_CONNECTOR_ENTRIES, now);
}

/**
 * Builds an FNV-like short signature over top record IDs for deterministic synthesis cache hits.
 */
export function buildSynthesisCacheKey(
  prompt: string,
  lens: SearchLens,
  model: string,
  recordIds: string[],
): string {
  const idsSig = recordIds.slice(0, 15).join(',');
  return `${normalizeCacheText(prompt)}|${lens}|${model.trim()}|${idsSig}`;
}

export function getCachedSynthesis(
  key: string,
  now = Date.now(),
): InvestigationSynthesis | null {
  const { synthesisCache } = getCacheState();
  return getLruEntry(synthesisCache, key, now);
}

export function setCachedSynthesis(
  key: string,
  value: InvestigationSynthesis,
  now = Date.now(),
  ttlMs = SYNTHESIS_TTL_MS,
): void {
  const { synthesisCache } = getCacheState();
  setLruEntry(synthesisCache, key, value, ttlMs, MAX_SYNTHESIS_ENTRIES, now);
}

/**
 * Normalizes full-sweep cache keys so repeated starter-prompt or rabbit-hole
 * clicks return from RAM in ~1ms with zero external calls.
 */
export function buildSweepCacheKey(parts: {
  prompt: string;
  lens: SearchLens;
  speedMode: SweepSpeedMode;
  deepSocialDork: boolean;
  freeWebProvider: string;
  disabledSources: SourceId[];
  excludedSources: SourceId[];
}): string {
  const disabledSig = [...parts.disabledSources].sort().join(',');
  const excludedSig = [...parts.excludedSources].sort().join(',');
  return [
    normalizeCacheText(parts.prompt),
    parts.lens,
    parts.speedMode,
    parts.deepSocialDork ? 'dork1' : 'dork0',
    parts.freeWebProvider || 'none',
    disabledSig,
    excludedSig,
  ].join('|');
}

export function getCachedSweepResponse(
  key: string,
  now = Date.now(),
): InvestigationResponse | null {
  const { sweepCache } = getCacheState();
  return getLruEntry(sweepCache, key, now);
}

export function setCachedSweepResponse(
  key: string,
  value: InvestigationResponse,
  now = Date.now(),
  ttlMs = SWEEP_TTL_MS,
): void {
  const { sweepCache } = getCacheState();
  setLruEntry(sweepCache, key, value, ttlMs, MAX_SWEEP_ENTRIES, now);
}

export function getCachedWaybackUrl(
  normUrlKey: string,
  now = Date.now(),
): WaybackUrlLookupResult | null {
  const { waybackUrlCache } = getCacheState();
  return getLruEntry(waybackUrlCache, normUrlKey, now);
}

export function setCachedWaybackUrl(
  normUrlKey: string,
  value: WaybackUrlLookupResult,
  now = Date.now(),
  ttlMs = WAYBACK_TTL_MS,
): void {
  const { waybackUrlCache } = getCacheState();
  setLruEntry(waybackUrlCache, normUrlKey, value, ttlMs, MAX_WAYBACK_ENTRIES, now);
}

/**
 * Single-flight request coalescing: deduplicates simultaneous identical cold-cache
 * upstream calls so 50 concurrent clicks trigger only 1 outbound fetch.
 */
export function runSingleFlight<T>(
  bucket: 'connector' | 'sweep' | 'wayback',
  key: string,
  factory: () => Promise<T>,
): Promise<T> {
  const { inFlight } = getCacheState();
  const fullKey = `${bucket}:${key}`;
  const existing = inFlight.get(fullKey) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = Promise.resolve()
    .then(factory)
    .finally(() => {
      if (inFlight.get(fullKey) === promise) {
        inFlight.delete(fullKey);
      }
    });

  inFlight.set(fullKey, promise);
  return promise;
}

/**
 * Proactive global outbound token bucket + concurrency cap for strict upstreams
 * (Wayback CDX, SEC EDGAR, GDELT, LittleSis, PullPush, CourtListener).
 */
export function tryAcquireOutboundSlot(
  sourceId: SourceId,
  now = Date.now(),
): { ok: true; release: () => void } | { ok: false; reason: string } {
  const rule = OUTBOUND_LIMIT_RULES[sourceId];
  if (!rule) {
    return { ok: true, release: () => {} };
  }

  const { outboundLimits } = getCacheState();
  let state = outboundLimits.get(sourceId);
  if (!state) {
    state = { timestamps: [], active: 0 };
    outboundLimits.set(sourceId, state);
  }

  const cutoff = now - rule.windowMs;
  state.timestamps = state.timestamps.filter((ts) => ts > cutoff);

  if (
    state.active >= rule.maxConcurrent ||
    state.timestamps.length >= rule.maxPerWindow
  ) {
    return {
      ok: false,
      reason: 'Protected upstream limit (busy — retry shortly)',
    };
  }

  state.active += 1;
  state.timestamps.push(now);

  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      state!.active = Math.max(0, state!.active - 1);
    },
  };
}

function breakerThresholdFor(sourceId: SourceId): number {
  if (sourceId === 'free_web' || sourceId === 'youtube') return 4;
  if (sourceId === 'reddit' || sourceId === 'public_handles') return 3;
  return 2;
}

export function getCircuitBreakerPauseReason(
  sourceId: SourceId,
  now = Date.now(),
): string | null {
  const { breakerState } = getCacheState();
  const st = breakerState.get(sourceId);
  if (!st || st.pausedUntil <= 0) return null;
  if (now < st.pausedUntil) {
    return 'Auto-paused 2m after repeated timeouts';
  }
  // Cooldown expired — reset so next search can cleanly probe again
  breakerState.delete(sourceId);
  return null;
}

export function recordConnectorSuccess(sourceId: SourceId): void {
  const { breakerState } = getCacheState();
  breakerState.delete(sourceId);
}

export function recordConnectorFailure(
  sourceId: SourceId,
  reason: string,
  now = Date.now(),
): void {
  const { breakerState } = getCacheState();
  const prev = breakerState.get(sourceId);
  // If already paused inside window, keep pausedUntil intact
  if (prev && prev.pausedUntil > now) return;

  const baseCount =
    prev && prev.pausedUntil <= now && prev.pausedUntil > 0
      ? 0
      : (prev?.consecutiveFailures ?? 0);
  const nextCount = baseCount + 1;
  const threshold = breakerThresholdFor(sourceId);

  breakerState.set(sourceId, {
    consecutiveFailures: nextCount,
    pausedUntil: nextCount >= threshold ? now + CIRCUIT_COOLDOWN_MS : 0,
    lastReason: reason,
  });
}
