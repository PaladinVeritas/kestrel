import { AppSettings, ExecutionOrigin, SourceId, SourceStatus } from '@/types/search';
import {
  CLIENT_DIRECT_SOURCE_SET,
  clientHandledSourceIds,
  relaySweepConfig,
} from '@/lib/clientSearch';

// Per-browser record of recent live runs, so the Sources drawer can say whether
// each connector has been answering. Not sensitive: outcomes and timings only.

const STORAGE_KEY = 'darksearch_source_health_v1';
const WINDOW = 6;
const MAX_AGE_MS = 24 * 60 * 60_000;

interface HealthRun {
  t: number;
  ok: boolean;
  ms: number;
  timeout?: boolean;
  err?: string;
}

/** Keyed `${origin}:${sourceId}`; each origin is judged separately. */
export type HealthStore = Record<string, HealthRun[]>;

export type HealthState = 'reliable' | 'unstable' | 'failing' | 'untested';

export interface SourceHealth {
  state: HealthState;
  runs: number;
  answered: number;
  timeouts: number;
  medianMs?: number;
  lastRunAt?: number;
  lastError?: string;
}

export function loadHealthStore(): HealthStore {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as HealthStore) : {};
  } catch {
    return {};
  }
}

/**
 * Adds one sweep's live outcomes. Cached results and skips (mode routing,
 * Settings, missing keys, rate-limit pauses) say nothing about reachability,
 * so only answers, errors and timeouts count.
 */
export function recordSweep(statuses: SourceStatus[], now = Date.now()): HealthStore {
  const store = loadHealthStore();
  for (const s of statuses) {
    if (s.cached || !s.executionOrigin) continue;
    const ok = s.status === 'ok' || s.status === 'empty';
    const failed = s.status === 'error' || (s.status === 'skipped' && s.timedOut);
    if (!ok && !failed) continue;
    const key = `${s.executionOrigin}:${s.sourceId}`;
    const run: HealthRun = {
      t: now,
      ok,
      ms: s.durationMs,
      ...(s.timedOut ? { timeout: true } : {}),
      ...(!ok && s.message ? { err: s.message.slice(0, 160) } : {}),
    };
    store[key] = [
      ...(store[key] ?? []).filter((r) => now - r.t < MAX_AGE_MS),
      run,
    ].slice(-WINDOW);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage full or blocked: health stays in memory for this session.
  }
  return store;
}

export function healthOf(
  store: HealthStore,
  sourceId: SourceId,
  origin: ExecutionOrigin,
  now = Date.now(),
): SourceHealth {
  const runs = (store[`${origin}:${sourceId}`] ?? []).filter(
    (r) => now - r.t < MAX_AGE_MS,
  );
  if (runs.length === 0) {
    return { state: 'untested', runs: 0, answered: 0, timeouts: 0 };
  }
  const answered = runs.filter((r) => r.ok).length;
  const failures = runs.length - answered;
  const lastThree = runs.slice(-3);
  const okMs = runs.filter((r) => r.ok).map((r) => r.ms).sort((a, b) => a - b);
  const lastFailure = [...runs].reverse().find((r) => !r.ok);
  return {
    // One miss in a full window is tolerated; with fewer runs, any miss counts.
    state:
      lastThree.length === 3 && lastThree.every((r) => !r.ok)
        ? 'failing'
        : failures <= (runs.length >= WINDOW ? 1 : 0)
          ? 'reliable'
          : 'unstable',
    runs: runs.length,
    answered,
    timeouts: runs.filter((r) => r.timeout).length,
    medianMs: okMs.length ? okMs[Math.floor(okMs.length / 2)] : undefined,
    lastRunAt: runs[runs.length - 1].t,
    lastError: lastFailure?.err,
  };
}

/** Sources that exist only through the relay (raw TCP, user-defined hosts). */
export const RELAY_ONLY_SOURCE_IDS = new Set<SourceId>(['whois', 'custom']);

/** Where a source would run on the next search, from settings alone. */
export function currentOrigin(
  sourceId: SourceId,
  settings: AppSettings,
  relayUp: boolean,
): ExecutionOrigin {
  if (RELAY_ONLY_SOURCE_IDS.has(sourceId)) return 'relay';
  if (CLIENT_DIRECT_SOURCE_SET.has(sourceId)) {
    return settings.clientDirectFetch !== false || relayUp ? 'browser' : 'server';
  }
  return relayUp && clientHandledSourceIds(relaySweepConfig(settings)).includes(sourceId)
    ? 'relay'
    : 'server';
}
