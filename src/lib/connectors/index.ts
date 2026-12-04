import {
  QueryPlan,
  SearchLens,
  SearchRecord,
  SourceId,
  SourceStatus,
  SweepSpeedMode,
} from '@/types/search';
import {
  buildConnectorCacheKey,
  EMPTY_CONNECTOR_TTL_MS,
  getCachedConnectorResult,
  getCircuitBreakerPauseReason,
  getConnectorTtlMs,
  recordConnectorFailure,
  recordConnectorSuccess,
  runSingleFlight,
  setCachedConnectorResult,
  tryAcquireOutboundSlot,
} from '@/lib/searchCache';
import {
  deduplicateRawRecordsKeepingBest,
  finalizeMergedRecords,
} from '@/lib/recordMerge';
import { composeAbortSignal, ConnectorRunContext, isAbortError } from './http';
import { FreeWebConfig } from './freeWeb';
import { buildRelayTasks, ConnectorTask } from './relayTasks';
import {
  detectOsintTarget,
  getPrioritySourcesForTarget,
} from '@/lib/osintDetect';
import {
  buildBrowserDirectTasks,
  deriveSweepQueries,
  gateConnectorTask,
  skippedStatus,
} from './browserDirectTasks';
import { ALL_SOURCES } from '@/lib/sourcesMeta';

const VOLATILE_EMPTY_SOURCES = new Set<SourceId>([
  'reddit',
  'free_web',
  'public_handles',
  'google_news',
  'domain_osint',
]);

interface SettledConnectorEntry {
  task: ConnectorTask;
  result: { records: SearchRecord[]; skippedReason?: string };
  durationMs: number;
  error: Error | null;
  cached?: boolean;
  timedOut?: boolean;
}

export async function runFederatedSearch(options: {
  queryPlan: QueryPlan;
  lens: SearchLens;
  enabledSources: Record<SourceId, boolean>;
  excludeSources?: SourceId[];
  courtlistenerToken?: string;
  freeWebConfig?: FreeWebConfig;
  speedMode?: SweepSpeedMode;
  deferPostProcessing?: boolean;
}): Promise<{
  records: SearchRecord[];
  sourceStatuses: SourceStatus[];
  warnings: string[];
  filteredOutCount: number;
  precisionNote?: string;
  sweepDurationMs: number;
  cacheHits: number;
  rawCounts: Partial<Record<SourceId, number>>;
}> {
  const {
    queryPlan,
    lens,
    enabledSources,
    excludeSources = [],
    courtlistenerToken,
    freeWebConfig,
    speedMode = 'fast',
    deferPostProcessing = false,
  } = options;
  const excludeSet = new Set<SourceId>(excludeSources);
  const sweepStart = Date.now();
  const isThorough = speedMode === 'thorough';
  const osintTarget = detectOsintTarget(queryPlan.originalPrompt, { lens });
  const earlyExitMs = isThorough ? 7000 : 3800;
  const hardCapMs = isThorough
    ? 9800
    : osintTarget?.kind === 'handle'
      ? 6500
      : 5500;
  const q = deriveSweepQueries(queryPlan, lens, osintTarget);

  const resolvedWebConfig: FreeWebConfig = freeWebConfig ?? {
    provider: 'tavily',
  };

  const serverOnlyTasks = buildRelayTasks({
    q,
    lens,
    originalPrompt: queryPlan.originalPrompt,
    osintTarget,
    courtlistenerToken,
    freeWebConfig: resolvedWebConfig,
    skipBrowserDirectHandles: excludeSet.size > 0,
  });

  const sourceOrder = new Map(ALL_SOURCES.map((src, i) => [src.id, i]));
  const tasks: ConnectorTask[] = [
    ...serverOnlyTasks,
    ...buildBrowserDirectTasks(q, lens, queryPlan.originalPrompt, osintTarget).map(
      (task): ConnectorTask => ({
        ...task,
        run: async (ctx) => ({ records: await task.run(ctx) }),
      }),
    ),
  ].sort(
    (a, b) => (sourceOrder.get(a.sourceId) ?? 99) - (sourceOrder.get(b.sourceId) ?? 99),
  );

  const sourceStatuses: SourceStatus[] = [];
  const rawRecords: SearchRecord[] = [];
  const rawCountBySource = new Map<SourceId, number>();
  const warnings: string[] = [];

  const activeTasks: ConnectorTask[] = [];
  for (const task of tasks) {
    if (excludeSet.has(task.sourceId)) {
      sourceStatuses.push(skippedStatus(task, 'Browser direct', 'browser'));
      continue;
    }

    const skip = gateConnectorTask(task, {
      lens,
      enabledSources,
      osintTarget,
      isThorough,
      origin: 'server',
    });
    if (skip) {
      sourceStatuses.push(skip);
      continue;
    }

    activeTasks.push(task);
  }

  const entries = new Map<SourceId, SettledConnectorEntry>();
  const networkTasks: Array<{ task: ConnectorTask; cacheKey: string }> = [];
  let cacheHits = 0;

  const prioritySet = new Set<SourceId>(
    getPrioritySourcesForTarget(osintTarget),
  );

  for (const task of activeTasks) {
    const cacheKey = buildConnectorCacheKey({
      sourceId: task.sourceId,
      query: task.cacheQuery,
      lens: task.cacheLensSensitive ? lens : ('all' as SearchLens),
      extra: task.cacheExtra,
    });

    const cached = getCachedConnectorResult(cacheKey);
    if (cached) {
      cacheHits += 1;
      entries.set(task.sourceId, {
        task,
        result: {
          records: cached.records.map((rec) => ({ ...rec, lens })),
          skippedReason: cached.skippedReason,
        },
        durationMs: 0,
        error: null,
        cached: true,
      });
      continue;
    }

    if (!isThorough && !prioritySet.has(task.sourceId)) {
      const pausedReason = getCircuitBreakerPauseReason(task.sourceId);
      if (pausedReason) {
        entries.set(task.sourceId, {
          task,
          result: { records: [], skippedReason: pausedReason },
          durationMs: 0,
          error: null,
        });
        continue;
      }
    }

    networkTasks.push({ task, cacheKey });
  }

  if (networkTasks.length > 0) {
    const sweepController = new AbortController();

    let settledCount = 0;
    const priorityPending = new Set<SourceId>(
      networkTasks
        .map(({ task }) => task.sourceId)
        .filter((sid) => prioritySet.has(sid)),
    );
    let earlyElapsed = false;
    let resolved = false;

    await new Promise<void>((resolveSweep) => {
      let earlyTimer: ReturnType<typeof setTimeout> | null = null;
      let hardTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = () => {
        if (resolved) return;
        resolved = true;
        if (earlyTimer) clearTimeout(earlyTimer);
        if (hardTimer) clearTimeout(hardTimer);
        if (settledCount < networkTasks.length) {
          sweepController.abort('sweep_budget_exceeded');
        }
        resolveSweep();
      };

      const checkDone = () => {
        if (settledCount >= networkTasks.length) {
          finish();
          return;
        }
        if (
          earlyElapsed &&
          priorityPending.size === 0 &&
          settledCount >= Math.ceil(networkTasks.length * 0.75)
        ) {
          finish();
        }
      };

      earlyTimer = setTimeout(() => {
        earlyElapsed = true;
        checkDone();
      }, earlyExitMs);

      hardTimer = setTimeout(() => {
        finish();
      }, hardCapMs);

      for (const { task, cacheKey } of networkTasks) {
        const start = Date.now();
        const sharedPromise = runSingleFlight(
          'connector',
          `${cacheKey}|${isThorough ? 'thorough' : 'fast'}`,
          async () => {
            const slot = tryAcquireOutboundSlot(task.sourceId);
            if (!slot.ok) {
              return { records: [], skippedReason: slot.reason };
            }
            const { signal: upstreamSignal, cleanup } = composeAbortSignal(
              hardCapMs + 1500,
            );
            try {
              const ctx: ConnectorRunContext = {
                signal: upstreamSignal,
                thorough: isThorough,
              };
              const res = await task.run(ctx);
              recordConnectorSuccess(task.sourceId);
              if (!res.skippedReason) {
                const ttlMs =
                  res.records.length === 0 &&
                  VOLATILE_EMPTY_SOURCES.has(task.sourceId)
                    ? EMPTY_CONNECTOR_TTL_MS
                    : getConnectorTtlMs(task.sourceId);
                setCachedConnectorResult(cacheKey, res, Date.now(), ttlMs);
              }
              return res;
            } catch (err) {
              const errorObj =
                err instanceof Error ? err : new Error(String(err));
              const aborted = isAbortError(errorObj);
              recordConnectorFailure(
                task.sourceId,
                aborted ? 'timeout' : errorObj.message,
              );
              throw errorObj;
            } finally {
              cleanup();
              slot.release();
            }
          },
        );

        const raceWithSweep = new Promise<{
          records: SearchRecord[];
          skippedReason?: string;
        }>((resolveRace, rejectRace) => {
          const onSweepAbort = () => {
            rejectRace(new DOMException('sweep_budget_exceeded', 'AbortError'));
          };
          if (sweepController.signal.aborted) {
            onSweepAbort();
            return;
          }
          sweepController.signal.addEventListener('abort', onSweepAbort, {
            once: true,
          });
          sharedPromise.then(
            (val) => {
              sweepController.signal.removeEventListener('abort', onSweepAbort);
              resolveRace(val);
            },
            (err) => {
              sweepController.signal.removeEventListener('abort', onSweepAbort);
              rejectRace(err);
            },
          );
        });

        raceWithSweep
          .then((result) => {
            const durationMs = Date.now() - start;
            if (!resolved) {
              entries.set(task.sourceId, {
                task,
                result,
                durationMs,
                error: null,
              });
            }
          })
          .catch((err) => {
            const durationMs = Date.now() - start;
            const errorObj =
              err instanceof Error ? err : new Error(String(err));
            if (!resolved) {
              const aborted = isAbortError(errorObj);
              entries.set(task.sourceId, {
                task,
                result: { records: [] },
                durationMs,
                error: aborted ? null : errorObj,
                timedOut: aborted,
              });
            }
          })
          .finally(() => {
            settledCount += 1;
            priorityPending.delete(task.sourceId);
            checkDone();
          });
      }
    });

    // Record any stragglers still pending when the sweep budget deadline fired
    const deadlineMs = Date.now() - sweepStart;
    for (const { task } of networkTasks) {
      if (!entries.has(task.sourceId)) {
        entries.set(task.sourceId, {
          task,
          result: { records: [] },
          durationMs: deadlineMs,
          error: null,
          timedOut: true,
        });
      }
    }
  }

  const cachedSourceIds = new Set<SourceId>();

  const budgetLabel = `${(hardCapMs / 1000).toFixed(1)}s`;

  for (const task of activeTasks) {
    const entry = entries.get(task.sourceId);
    if (!entry) continue;
    const { result, durationMs, error, cached, timedOut } = entry;

    if (timedOut) {
      sourceStatuses.push({
        sourceId: task.sourceId,
        sourceName: task.sourceName,
        tier: task.tier,
        status: 'skipped',
        count: 0,
        durationMs,
        executionOrigin: 'server',
        timedOut: true,
        message: isThorough
          ? `Timed out (Thorough ${budgetLabel} budget)`
          : `Timed out (Fast ${budgetLabel} budget)`,
      });
      continue;
    }

    if (error) {
      sourceStatuses.push({
        sourceId: task.sourceId,
        sourceName: task.sourceName,
        tier: task.tier,
        status: 'error',
        count: 0,
        durationMs,
        executionOrigin: 'server',
        message: error.message,
      });
      warnings.push(`${task.sourceName}: ${error.message}`);
      continue;
    }

    if (result.skippedReason) {
      sourceStatuses.push({
        sourceId: task.sourceId,
        sourceName: task.sourceName,
        tier: task.tier,
        status: 'skipped',
        count: 0,
        durationMs,
        executionOrigin: 'server',
        message: result.skippedReason,
      });
      continue;
    }

    const count = result.records.length;
    rawCountBySource.set(task.sourceId, count);
    if (count > 0) {
      rawRecords.push(...result.records);
    }
    if (cached) {
      cachedSourceIds.add(task.sourceId);
    }

    sourceStatuses.push({
      sourceId: task.sourceId,
      sourceName: task.sourceName,
      tier: task.tier,
      status: count > 0 ? 'ok' : 'empty',
      count,
      durationMs,
      executionOrigin: 'server',
      ...(cached ? { message: 'Cached', cached: true } : {}),
    });
  }

  const rawCounts: Partial<Record<SourceId, number>> = {};
  for (const [sid, cnt] of rawCountBySource.entries()) {
    rawCounts[sid] = cnt;
  }

  if (deferPostProcessing) {
    const dedupedRaw = deduplicateRawRecordsKeepingBest(rawRecords);

    const orderMap = new Map(ALL_SOURCES.map((s, i) => [s.id, i]));
    const sortedStatuses = [...sourceStatuses].sort(
      (a, b) => (orderMap.get(a.sourceId) ?? 99) - (orderMap.get(b.sourceId) ?? 99),
    );

    return {
      records: dedupedRaw,
      sourceStatuses: sortedStatuses,
      warnings,
      filteredOutCount: 0,
      sweepDurationMs: Date.now() - sweepStart,
      cacheHits,
      rawCounts,
    };
  }

  const {
    records: selectedRecords,
    sourceStatuses: finalStatuses,
    filteredOutCount,
    precisionNote,
  } = finalizeMergedRecords({
    rawRecords,
    sourceStatuses,
    originalPrompt: queryPlan.originalPrompt,
    lens,
    rawCountBySource,
    cachedSourceIds,
    maxTotal: isThorough ? 100 : 80,
  });

  return {
    records: selectedRecords,
    sourceStatuses: finalStatuses,
    warnings,
    filteredOutCount,
    precisionNote,
    sweepDurationMs: Date.now() - sweepStart,
    cacheHits,
    rawCounts,
  };
}
