import {
  buildConnectionGraph,
  generateDeterministicRabbitHoles,
} from '@/lib/connections';
import {
  composeAbortSignal,
  ConnectorRunContext,
  isAbortError,
} from '@/lib/connectors/http';
import { searchBrowserDirectHandles } from '@/lib/connectors/publicHandlesBrowser';
import { searchWhois } from '@/lib/connectors/whois';
import { CustomSource, searchCustomSources } from '@/lib/customSources';
import {
  buildBrowserDirectTasks,
  deriveSweepQueries,
  gateConnectorTask,
  RELAY_SOURCE_IDS,
} from '@/lib/connectors/browserDirectTasks';
import type { FreeWebConfig } from '@/lib/connectors/freeWeb';
import type { ConnectorTask } from '@/lib/connectors/relayTasks';
import { buildDeterministicDigest } from '@/lib/digest';
import { detectOsintTarget } from '@/lib/osintDetect';
import { buildDeterministicQueryPlan } from '@/lib/queryPlan';
import { finalizeMergedRecords } from '@/lib/recordMerge';
import {
  AppSettings,
  CaseFile,
  ExecutionOrigin,
  InvestigationResponse,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceStatus,
  SweepSpeedMode,
  WorkspaceModeId,
} from '@/types/search';

/**
 * Empirically verified CORS-open, zero-key public APIs that execute cleanly
 * directly from the user's browser (distributing rate limits across visitor IPs).
 */
export const CLIENT_DIRECT_SOURCE_IDS = [
  'wikipedia',
  'wikisource',
  'wikidata',
  'openalex',
  'crossref',
  'internet_archive',
  'open_library',
  'federal_register',
  'hackernews',
  'stackexchange',
  'gleif',
  'documentcloud',
  'orcid',
] as const satisfies readonly SourceId[];

export const CLIENT_DIRECT_SOURCE_SET = new Set<SourceId>(
  CLIENT_DIRECT_SOURCE_IDS,
);

/** What a relay sweep needs; null while the relay is off or not running. */
export interface RelaySweepConfig {
  courtlistenerToken?: string;
  freeWebConfig?: FreeWebConfig;
  /** The relay was started with --socks. */
  socks?: boolean;
}

/**
 * Which keyed sources the relay can take over: only with the user's own key,
 * which then goes from the relay straight to the provider instead of to us.
 * The server's SearXNG stays server-side.
 */
export function relaySweepConfig(settings: AppSettings, socks?: boolean): RelaySweepConfig {
  const freeWebKey = settings.freeWebApiKey.trim();
  const courtlistenerToken = settings.courtlistenerToken.trim();
  const ownFreeWebKey =
    Boolean(freeWebKey) &&
    (settings.freeWebProvider === 'tavily' ||
      settings.freeWebProvider === 'brave' ||
      settings.freeWebProvider === 'serper');
  return {
    courtlistenerToken: courtlistenerToken || undefined,
    freeWebConfig: ownFreeWebKey
      ? {
          provider: settings.freeWebProvider,
          apiKey: freeWebKey,
          deepSocialDork: Boolean(settings.deepSocialDork),
        }
      : undefined,
    socks,
  };
}

/** Sources the browser sweep runs, so the server can skip them. */
export function clientHandledSourceIds(relay: RelaySweepConfig | null): SourceId[] {
  if (!relay) return [...CLIENT_DIRECT_SOURCE_IDS];
  return [
    ...CLIENT_DIRECT_SOURCE_IDS,
    // Without the user's own token the server may still have one in its env.
    ...RELAY_SOURCE_IDS.filter((id) => id !== 'courtlistener' || Boolean(relay.courtlistenerToken)),
    ...(relay.freeWebConfig ? (['free_web'] as const) : []),
  ];
}

const BROWSER_CACHE_TTL_MS = 20 * 60_000;
const BROWSER_EMPTY_TTL_MS = 45_000;
const MAX_BROWSER_CACHE_ENTRIES = 300;

interface BrowserCacheEntry {
  records: SearchRecord[];
  expiresAt: number;
}

const browserCache = new Map<string, BrowserCacheEntry>();

function normalizeClientCachePart(raw: string): string {
  return raw
    .trim()
    .replace(/[?!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getBrowserCache(key: string, now = Date.now()): SearchRecord[] | null {
  const entry = browserCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    browserCache.delete(key);
    return null;
  }
  browserCache.delete(key);
  browserCache.set(key, entry);
  return entry.records;
}

function setBrowserCache(
  key: string,
  records: SearchRecord[],
  now = Date.now(),
  ttlMs = records.length === 0 ? BROWSER_EMPTY_TTL_MS : BROWSER_CACHE_TTL_MS,
): void {
  if (browserCache.has(key)) {
    browserCache.delete(key);
  }
  browserCache.set(key, { records, expiresAt: now + ttlMs });
  while (browserCache.size > MAX_BROWSER_CACHE_ENTRIES) {
    const oldestKey = browserCache.keys().next().value;
    if (oldestKey === undefined) break;
    browserCache.delete(oldestKey);
  }
}

export interface ClientDirectResult {
  /** Every source this sweep was responsible for (the server skipped them). */
  handledSourceIds: Set<SourceId>;
  rawRecords: SearchRecord[];
  rawCountBySource: Map<SourceId, number>;
  cachedSourceIds: Set<SourceId>;
  sourceStatuses: SourceStatus[];
  warnings: string[];
  cacheHits: number;
  durationMs: number;
}

export async function runClientDirectConnectors(options: {
  prompt: string;
  lens: SearchLens;
  enabledSources: Record<SourceId, boolean>;
  speedMode?: SweepSpeedMode;
  signal?: AbortSignal;
  bypassCache?: boolean;
  /** Set while the local relay is connected: the browser also runs the non-CORS sources. */
  relay?: RelaySweepConfig | null;
  customSources?: CustomSource[];
}): Promise<ClientDirectResult> {
  const start = Date.now();
  const {
    prompt,
    lens,
    enabledSources,
    speedMode = 'fast',
    signal: callerSignal,
    bypassCache = false,
    relay = null,
    customSources = [],
  } = options;

  const isThorough = speedMode === 'thorough';
  // With the relay, this sweep also runs the server's sources, so it uses the
  // server's budgets (connectors/index.ts) instead of the tighter browser ones.
  const budgetMs = relay ? (isThorough ? 9800 : 5500) : isThorough ? 9000 : 5400;
  const earlyExitMs = relay ? (isThorough ? 7000 : 3800) : isThorough ? 5500 : 2800;
  const speedLabel = isThorough ? 'Thorough' : 'Fast';
  const timedOutMsg = `Timed out (${speedLabel} ${(budgetMs / 1000).toFixed(1)}s budget)`;
  const deferredMsg = `Deferred (${speedLabel} ${(earlyExitMs / 1000).toFixed(1)}s early-exit)`;

  const queryPlan = buildDeterministicQueryPlan(prompt, lens);
  const osintTarget = detectOsintTarget(queryPlan.originalPrompt, { lens });
  const q = deriveSweepQueries(queryPlan, lens, osintTarget);

  // What the server was told to skip. Without the relay, Handle Pivot runs on
  // both sides and is merged, so it isn't in this set.
  const handledSourceIds = new Set(clientHandledSourceIds(relay));
  // With the relay, everything but the CORS-open sources goes through it.
  const originOf = (sid: SourceId): ExecutionOrigin =>
    relay && !CLIENT_DIRECT_SOURCE_SET.has(sid) ? 'relay' : 'browser';
  const needsRelay = async () => ({
    records: [],
    skippedReason: 'Needs the local relay (Sources → Local relay)',
  });
  const tasks: ConnectorTask[] = buildBrowserDirectTasks(
    q,
    lens,
    prompt,
    osintTarget,
  ).map(
    (task): ConnectorTask => ({
      ...task,
      run: async (ctx) => ({ records: await task.run(ctx) }),
    }),
  );
  if (relay) {
    // Loaded only for relay users, so the main bundle doesn't carry these connectors.
    const { buildRelayTasks } = await import('@/lib/connectors/relayTasks');
    const relayTasks = buildRelayTasks({
      q,
      lens,
      originalPrompt: queryPlan.originalPrompt,
      osintTarget,
      courtlistenerToken: relay.courtlistenerToken,
      freeWebConfig: relay.freeWebConfig,
      skipBrowserDirectHandles: false,
    }).filter((task) => handledSourceIds.has(task.sourceId));
    tasks.push(...relayTasks);
  } else if (osintTarget?.kind === 'handle' || lens === 'osint') {
    // Browser-safe subset of Handle Pivot; the server runs the rest.
    tasks.push({
      sourceId: 'public_handles',
      sourceName: 'Handle Pivot',
      tier: 'community',
      cacheQuery: q.personHandleQ,
      cacheLensSensitive: true,
      cacheExtra: `${osintTarget?.kind ?? 'general'}:${prompt}`,
      run: async (ctx) => ({
        records: await searchBrowserDirectHandles(q.personHandleQ, lens, prompt, ctx),
      }),
    });
  }

  if (osintTarget?.kind === 'domain') {
    // Port-43 WHOIS needs raw TCP, so only the relay can run it.
    const domain = osintTarget.value;
    tasks.push({
      sourceId: 'whois',
      sourceName: 'WHOIS (local relay)',
      tier: 'primary',
      cacheQuery: domain,
      run: relay ? (ctx) => searchWhois(domain, lens, ctx) : needsRelay,
    });
  }

  const customDefs = customSources.filter((d) => d.enabled);
  if (customDefs.length > 0) {
    tasks.push({
      sourceId: 'custom',
      sourceName: 'Custom sources',
      tier: 'archive',
      cacheQuery: q.topicalCoreQ,
      cacheLensSensitive: true,
      // Editing a definition must not serve the old definition's cached results.
      cacheExtra: customDefs.map((d) => `${d.id}:${d.urlTemplate}:${d.modes.join(',')}`).join('|'),
      run: relay
        ? (ctx) =>
            searchCustomSources(customDefs, q.topicalCoreQ, lens, ctx, Boolean(relay.socks))
        : needsRelay,
    });
  }

  const sourceStatuses: SourceStatus[] = [];
  const rawRecords: SearchRecord[] = [];
  const rawCountBySource = new Map<SourceId, number>();
  const cachedSourceIds = new Set<SourceId>();
  const warnings: string[] = [];
  let cacheHits = 0;

  const activeTasks: Array<{ task: ConnectorTask; cacheKey: string }> = [];

  for (const task of tasks) {
    const skip = gateConnectorTask(task, {
      lens,
      enabledSources,
      osintTarget,
      isThorough,
      origin: originOf(task.sourceId),
    });
    if (skip) {
      sourceStatuses.push(skip);
      continue;
    }

    const cacheKey = `${task.sourceId}|${normalizeClientCachePart(task.cacheQuery)}|${
      task.cacheLensSensitive ? lens : 'all'
    }|${task.cacheExtra ? normalizeClientCachePart(task.cacheExtra) : ''}`;

    if (!bypassCache) {
      const cached = getBrowserCache(cacheKey);
      if (cached) {
        cacheHits += 1;
        cachedSourceIds.add(task.sourceId);
        const mapped = cached.map((r) => ({ ...r, lens }));
        rawRecords.push(...mapped);
        rawCountBySource.set(task.sourceId, mapped.length);
        sourceStatuses.push({
          sourceId: task.sourceId,
          sourceName: task.sourceName,
          tier: task.tier,
          status: mapped.length > 0 ? 'ok' : 'empty',
          count: mapped.length,
          durationMs: 0,
          message:
            originOf(task.sourceId) === 'relay' ? 'Relay cached' : 'Browser cached',
          executionOrigin: originOf(task.sourceId),
          cached: true,
        });
        continue;
      }
    }

    activeTasks.push({ task, cacheKey });
  }

  if (activeTasks.length > 0) {
    const { signal: upstreamSignal, cleanup } = composeAbortSignal(
      budgetMs + 1000,
      callerSignal,
    );
    const ctx: ConnectorRunContext = { signal: upstreamSignal, thorough: isThorough };
    const statusMap = new Map<SourceId, SourceStatus>();
    let settledCount = 0;
    let earlyElapsed = false;
    let timedOutAtHardLimit = false;
    let resolved = false;

    try {
      await new Promise<void>((resolveSweep, rejectSweep) => {
        let earlyTimer: ReturnType<typeof setTimeout> | null = null;
        let hardTimer: ReturnType<typeof setTimeout> | null = null;
        let callerAbortHandler: (() => void) | null = null;

        const finish = (err?: unknown) => {
          if (resolved) return;
          resolved = true;
          if (earlyTimer) clearTimeout(earlyTimer);
          if (hardTimer) clearTimeout(hardTimer);
          if (callerSignal && callerAbortHandler) {
            callerSignal.removeEventListener('abort', callerAbortHandler);
          }
          if (err !== undefined) {
            rejectSweep(err);
          } else {
            resolveSweep();
          }
        };

        const checkDone = () => {
          if (settledCount >= activeTasks.length) {
            finish();
            return;
          }
          if (
            earlyElapsed &&
            settledCount >= Math.ceil(activeTasks.length * 0.8)
          ) {
            finish();
          }
        };

        if (callerSignal) {
          if (callerSignal.aborted) {
            finish(
              callerSignal.reason ?? new DOMException('Aborted', 'AbortError'),
            );
            return;
          }
          callerAbortHandler = () => {
            finish(
              callerSignal.reason ?? new DOMException('Aborted', 'AbortError'),
            );
          };
          callerSignal.addEventListener('abort', callerAbortHandler, {
            once: true,
          });
        }

        earlyTimer = setTimeout(() => {
          earlyElapsed = true;
          checkDone();
        }, earlyExitMs);

        hardTimer = setTimeout(() => {
          timedOutAtHardLimit = true;
          finish();
        }, budgetMs);

        for (const { task, cacheKey } of activeTasks) {
          const t0 = Date.now();
          task
            .run(ctx)
            .then(({ records: recs, skippedReason, note }) => {
              const dur = Date.now() - t0;
              if (!skippedReason) setBrowserCache(cacheKey, recs);
              if (!resolved) {
                rawRecords.push(...recs);
                rawCountBySource.set(task.sourceId, recs.length);
                statusMap.set(task.sourceId, {
                  sourceId: task.sourceId,
                  sourceName: task.sourceName,
                  tier: task.tier,
                  status: skippedReason
                    ? 'skipped'
                    : recs.length > 0
                      ? 'ok'
                      : 'empty',
                  count: recs.length,
                  durationMs: dur,
                  message:
                    skippedReason ??
                    note ??
                    (recs.length === 0
                      ? undefined
                      : originOf(task.sourceId) === 'relay'
                        ? 'Via local relay'
                        : 'Browser direct'),
                  note,
                  executionOrigin: originOf(task.sourceId),
                });
              }
            })
            .catch((err) => {
              const dur = Date.now() - t0;
              if (callerSignal?.aborted) {
                finish(err);
                return;
              }
              if (!resolved) {
                const aborted = isAbortError(err);
                const msg = aborted
                  ? timedOutMsg
                  : err instanceof Error
                    ? err.message
                    : 'Browser fetch unavailable';
                statusMap.set(task.sourceId, {
                  sourceId: task.sourceId,
                  sourceName: task.sourceName,
                  tier: task.tier,
                  status: aborted ? 'skipped' : 'error',
                  count: 0,
                  durationMs: dur,
                  message: msg,
                  executionOrigin: originOf(task.sourceId),
                  ...(aborted ? { timedOut: true } : {}),
                });
                if (!aborted) {
                  warnings.push(
                    `${task.sourceName} (${originOf(task.sourceId)}): ${msg}`,
                  );
                }
              }
            })
            .finally(() => {
              settledCount += 1;
              checkDone();
            });
        }
      });

      const elapsedMs = Date.now() - start;
      for (const { task } of activeTasks) {
        const st = statusMap.get(task.sourceId);
        if (st) {
          sourceStatuses.push(st);
        } else {
          sourceStatuses.push({
            sourceId: task.sourceId,
            sourceName: task.sourceName,
            tier: task.tier,
            status: 'skipped',
            count: 0,
            durationMs: elapsedMs,
            message: timedOutAtHardLimit ? timedOutMsg : deferredMsg,
            executionOrigin: originOf(task.sourceId),
            // Deferred sources were cut by the early exit, not proven slow.
            ...(timedOutAtHardLimit ? { timedOut: true } : {}),
          });
        }
      }
    } finally {
      if (settledCount >= activeTasks.length || callerSignal?.aborted) {
        cleanup();
      } else {
        setTimeout(cleanup, budgetMs + 1500);
      }
    }
  }

  return {
    handledSourceIds,
    rawRecords,
    rawCountBySource,
    cachedSourceIds,
    sourceStatuses,
    warnings,
    cacheHits,
    durationMs: Date.now() - start,
  };
}

/**
 * Merges browser-direct records with server-side records in zero extra round-trips,
 * running shared dedup, relevance scoring, bridge graph & deterministic digest.
 */
export function mergeClientAndServerInvestigation(options: {
  serverResponse: InvestigationResponse;
  clientResult: ClientDirectResult;
  prompt: string;
  lens: SearchLens;
  workspaceMode: WorkspaceModeId;
  cases?: CaseFile[];
}): InvestigationResponse {
  const {
    serverResponse,
    clientResult,
    prompt,
    lens,
    workspaceMode,
    cases = [],
  } = options;

  const handled = clientResult.handledSourceIds;
  const mergedRawRecords: SearchRecord[] = [
    ...serverResponse.records.filter((r) => !handled.has(r.sourceId)),
    ...clientResult.rawRecords,
  ];

  const mergedStatusMap = new Map<SourceId, SourceStatus>();
  for (const st of serverResponse.sourceStatuses) {
    mergedStatusMap.set(st.sourceId, st);
  }
  for (const st of clientResult.sourceStatuses) {
    const prev = mergedStatusMap.get(st.sourceId);
    if (prev && st.sourceId === 'public_handles' && !handled.has('public_handles')) {
      const combinedCount = prev.count + st.count;
      const status =
        combinedCount > 0
          ? 'ok'
          : prev.status === 'error' && st.status === 'error'
            ? 'error'
            : prev.status === 'skipped' && st.status === 'skipped'
              ? 'skipped'
              : 'empty';
      mergedStatusMap.set('public_handles', {
        ...prev,
        status,
        count: combinedCount,
        durationMs: Math.max(prev.durationMs, st.durationMs),
        executionOrigin: st.count > 0 && prev.count === 0 ? 'browser' : prev.executionOrigin,
        message:
          prev.count > 0 && st.count > 0
            ? 'Hybrid (server + browser)'
            : st.count > 0
              ? st.message
              : prev.message,
      });
    } else {
      mergedStatusMap.set(st.sourceId, st);
    }
  }

  const rawCountBySource = new Map<SourceId, number>();
  for (const r of mergedRawRecords) {
    rawCountBySource.set(
      r.sourceId,
      (rawCountBySource.get(r.sourceId) ?? 0) + 1,
    );
  }
  if (serverResponse.serverRawCounts) {
    for (const [sid, cnt] of Object.entries(serverResponse.serverRawCounts)) {
      if (typeof cnt === 'number' && !handled.has(sid as SourceId)) {
        rawCountBySource.set(sid as SourceId, cnt);
      }
    }
  }
  for (const [sid, cnt] of clientResult.rawCountBySource.entries()) {
    if (sid === 'public_handles' && !handled.has('public_handles')) {
      const serverRaw = serverResponse.serverRawCounts?.public_handles ?? 0;
      rawCountBySource.set(sid, serverRaw + cnt);
    } else {
      rawCountBySource.set(sid, cnt);
    }
  }

  const cachedIds = new Set<SourceId>(clientResult.cachedSourceIds);
  for (const st of serverResponse.sourceStatuses) {
    if (
      st.executionOrigin !== 'browser' &&
      (st.message === 'Cached' || st.message?.includes('cached'))
    ) {
      cachedIds.add(st.sourceId);
    }
  }

  const finalized = finalizeMergedRecords({
    rawRecords: mergedRawRecords,
    sourceStatuses: Array.from(mergedStatusMap.values()),
    originalPrompt: serverResponse.queryPlan.originalPrompt || prompt,
    lens,
    rawCountBySource,
    cachedSourceIds: cachedIds,
    maxTotal: serverResponse.timing?.speedMode === 'thorough' ? 100 : 80,
  });

  const graph = buildConnectionGraph(finalized.records, prompt, cases);
  const deterministicDigest = buildDeterministicDigest({
    prompt,
    lens,
    mode: workspaceMode,
    records: finalized.records,
    graph,
    sourceStatuses: finalized.sourceStatuses,
  });
  const deterministicRabbitHoles = generateDeterministicRabbitHoles(
    prompt,
    graph,
    finalized.records,
  );

  return {
    ...serverResponse,
    records: finalized.records,
    sourceStatuses: finalized.sourceStatuses,
    graph,
    deterministicDigest,
    deterministicRabbitHoles,
    filteredOutCount: finalized.filteredOutCount,
    precisionNote: finalized.precisionNote,
    warnings: [
      ...serverResponse.warnings,
      ...clientResult.warnings,
    ].slice(0, 12),
    timing: serverResponse.timing
      ? {
          ...serverResponse.timing,
          cacheHits:
            (serverResponse.timing.cacheHits ?? 0) + clientResult.cacheHits,
          clientHandledCount: clientResult.sourceStatuses.filter(
            (s) => s.status !== 'skipped',
          ).length,
        }
      : undefined,
  };
}
