import { NextRequest, NextResponse } from 'next/server';
import { runFederatedSearch } from '@/lib/connectors';
import { FreeWebConfig } from '@/lib/connectors/freeWeb';
import {
  buildConnectionGraph,
  generateDeterministicRabbitHoles,
} from '@/lib/connections';
import { buildDeepLinks } from '@/lib/deepLinks';
import { buildDeterministicDigest } from '@/lib/digest';
import {
  inferModeFromLens,
  normalizeLens,
} from '@/lib/modes';
import {
  buildDeterministicQueryPlan,
  getCachedSynthesisForRecords,
  planSearchQueries,
  resolveByokAiFromRequest,
  synthesizeInvestigation,
} from '@/lib/nanogpt';
import { ALL_SOURCES, DEFAULT_ENABLED_SOURCES } from '@/lib/sourcesMeta';
import { checkSearchRateLimit } from '@/lib/rateLimit';
import {
  buildSweepCacheKey,
  getCachedSweepResponse,
  runSingleFlight,
  setCachedSweepResponse,
} from '@/lib/searchCache';
import { detectOsintTarget, getPrioritySourcesForTarget } from '@/lib/osintDetect';
import { validateSafeOutboundUrl } from '@/lib/security';
import {
  FreeWebProvider,
  InvestigationResponse,
  InvestigationSynthesis,
  SearchLens,
  SourceId,
  SweepSpeedMode,
  WorkspaceModeId,
} from '@/types/search';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_PROMPT_LENGTH = 500;

interface SearchRequestBody {
  prompt?: string;
  lens?: SearchLens;
  enabledSources?: Partial<Record<SourceId, boolean>>;
  clientHandledSources?: SourceId[];
  useAiPlanner?: boolean;
  useAiSynthesis?: boolean;
  deepSocialDork?: boolean;
  model?: string;
  deferSynthesis?: boolean;
  speedMode?: SweepSpeedMode;
}

const VALID_SOURCE_ID_SET = new Set<string>(ALL_SOURCES.map((s) => s.id));

function resolveFreeWebConfig(req: NextRequest): FreeWebConfig {
  const rawProvider = req.headers.get('x-freeweb-provider')?.trim() as
    | FreeWebProvider
    | undefined;
  const headerKey = req.headers.get('x-freeweb-key')?.trim() || '';
  const headerSearxng = req.headers.get('x-searxng-url')?.trim() || '';
  const serverSearxngUrl = process.env.SEARXNG_URL?.trim() || '';
  const allowCustomSearxng =
    !serverSearxngUrl &&
    (process.env.NODE_ENV !== 'production' ||
      process.env.ALLOW_CUSTOM_SEARXNG_HEADER?.trim() === 'true');

  if (rawProvider === 'none') {
    return { provider: 'none' };
  }

  if (rawProvider === 'searxng') {
    if (allowCustomSearxng && headerSearxng) {
      const check = validateSafeOutboundUrl(headerSearxng, {
        allowLocalDev: process.env.NODE_ENV !== 'production',
      });
      if (check.ok) {
        return { provider: 'searxng', searxngUrl: check.url, customSearxng: true };
      }
      throw new Error(`Rejected SearXNG URL: ${check.reason}`);
    }
    if (serverSearxngUrl) {
      return {
        provider: 'searxng',
        searxngUrl: serverSearxngUrl,
        hideProviderLabel: true,
      };
    }
    return { provider: 'searxng', searxngUrl: '', hideProviderLabel: true };
  }

  if (rawProvider && headerKey) {
    return { provider: rawProvider, apiKey: headerKey };
  }

  // Fallback to server environment Live Web (respect optional FREE_WEB_PROVIDER priority)
  const preferred = process.env.FREE_WEB_PROVIDER?.trim().toLowerCase();
  const candidates: Array<{
    name: Exclude<FreeWebProvider, 'none'>;
    resolve: () => FreeWebConfig | null;
  }> = [
    {
      name: 'tavily',
      resolve: () =>
        process.env.TAVILY_API_KEY?.trim()
          ? {
              provider: 'tavily',
              apiKey: process.env.TAVILY_API_KEY.trim(),
              hideProviderLabel: true,
            }
          : null,
    },
    {
      name: 'brave',
      resolve: () =>
        process.env.BRAVE_SEARCH_API_KEY?.trim()
          ? {
              provider: 'brave',
              apiKey: process.env.BRAVE_SEARCH_API_KEY.trim(),
              hideProviderLabel: true,
            }
          : null,
    },
    {
      name: 'serper',
      resolve: () =>
        process.env.SERPER_API_KEY?.trim()
          ? {
              provider: 'serper',
              apiKey: process.env.SERPER_API_KEY.trim(),
              hideProviderLabel: true,
            }
          : null,
    },
    {
      name: 'searxng',
      resolve: () =>
        serverSearxngUrl
          ? {
              provider: 'searxng',
              searxngUrl: serverSearxngUrl,
              hideProviderLabel: true,
            }
          : null,
    },
  ];

  if (preferred) {
    const preferredMatch = candidates
      .find((c) => c.name === preferred)
      ?.resolve();
    if (preferredMatch) return preferredMatch;
  }

  for (const c of candidates) {
    const resolved = c.resolve();
    if (resolved) return resolved;
  }

  return {
    provider: 'none',
  };
}

export async function POST(req: NextRequest) {
  const reqStart = Date.now();
  try {
    const rl = checkSearchRateLimit(req);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Search rate limit reached (${rl.limit} searches per 10 min). Try again in ${rl.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rl.retryAfterSec) },
        },
      );
    }

    const body = (await req.json().catch(() => null)) as SearchRequestBody | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object' },
        { status: 400 },
      );
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      return NextResponse.json(
        { error: 'Search prompt is required' },
        { status: 400 },
      );
    }

    if (prompt.length > MAX_PROMPT_LENGTH) {
      return NextResponse.json(
        {
          error: `Search prompt must be ${MAX_PROMPT_LENGTH} characters or less.`,
        },
        { status: 400 },
      );
    }

    const lens: SearchLens = normalizeLens(body.lens);

    // Modes map 1:1 to lenses, so the lens alone decides the mode (and the
    // sweep cache key doesn't need to include it).
    const workspaceMode: WorkspaceModeId = inferModeFromLens(lens);

    const effectiveSpeedMode: SweepSpeedMode =
      body.speedMode === 'thorough' ? 'thorough' : 'fast';
    const effectiveDeepSocialDork = Boolean(body.deepSocialDork);
    const effectiveEnabledSources: Record<SourceId, boolean> = {
      ...DEFAULT_ENABLED_SOURCES,
    };
    // Only known source ids with boolean values: unknown keys would otherwise
    // flow into the sweep cache key and let callers bust the cache at will.
    for (const [sid, enabled] of Object.entries(body.enabledSources ?? {})) {
      if (VALID_SOURCE_ID_SET.has(sid) && typeof enabled === 'boolean') {
        effectiveEnabledSources[sid as SourceId] = enabled;
      }
    }
    const validatedClientHandledSources: SourceId[] = Array.isArray(
      body.clientHandledSources,
    )
      ? Array.from(
          new Set(
            body.clientHandledSources.filter(
              (id): id is SourceId =>
                typeof id === 'string' && VALID_SOURCE_ID_SET.has(id),
            ),
          ),
        )
      : [];

    const byok = resolveByokAiFromRequest(req, body.model);
    const activeByok = byok.ok && byok.apiKey ? byok : null;

    const courtlistenerToken =
      req.headers.get('x-courtlistener-token')?.trim() ||
      process.env.COURTLISTENER_API_TOKEN?.trim() ||
      '';

    let freeWebConfig: FreeWebConfig;
    try {
      freeWebConfig = resolveFreeWebConfig(req);
    } catch (ssrfErr) {
      return NextResponse.json(
        {
          error:
            ssrfErr instanceof Error
              ? ssrfErr.message
              : 'Invalid custom web search configuration',
        },
        { status: 400 },
      );
    }
    freeWebConfig.deepSocialDork = effectiveDeepSocialDork;

    const disabledSources = (Object.keys(effectiveEnabledSources) as SourceId[])
      .filter((sid) => effectiveEnabledSources[sid] === false);

    // Only server-owned SearXNG configs set hideProviderLabel; a header URL that
    // was ignored (production, or SEARXNG_URL set) must not disable the cache.
    const usesCustomSearxng =
      freeWebConfig.provider === 'searxng' && !freeWebConfig.hideProviderLabel;

    const isSweepCacheEligible =
      !activeByok &&
      !req.headers.get('x-freeweb-key')?.trim() &&
      !usesCustomSearxng &&
      !req.headers.get('x-courtlistener-token')?.trim();

    const sweepCacheKey = isSweepCacheEligible
      ? buildSweepCacheKey({
          prompt,
          lens,
          speedMode: effectiveSpeedMode,
          deepSocialDork: effectiveDeepSocialDork,
          freeWebProvider: freeWebConfig.provider,
          disabledSources,
          excludedSources: validatedClientHandledSources,
        })
      : '';

    if (isSweepCacheEligible && sweepCacheKey) {
      const cachedPayload = getCachedSweepResponse(sweepCacheKey);
      if (cachedPayload) {
        return NextResponse.json({
          ...cachedPayload,
          // Replayed outcomes, not live runs: keeps them out of source health.
          sourceStatuses: cachedPayload.sourceStatuses.map((s) => ({ ...s, cached: true })),
          timing: {
            totalMs: Math.max(1, Date.now() - reqStart),
            plannerMs: cachedPayload.timing?.plannerMs ?? 0,
            sweepMs: cachedPayload.timing?.sweepMs ?? 0,
            cacheHits:
              cachedPayload.timing?.cacheHits ??
              cachedPayload.sourceStatuses.filter((s) => s.status === 'ok')
                .length,
            speedMode: cachedPayload.timing?.speedMode ?? effectiveSpeedMode,
            cachedResponse: true,
          },
        });
      }
    }

    const executeSearchPipeline = async (): Promise<InvestigationResponse> => {
      // 1. Query Planning (free BYOK AI Planner when user supplies an AI key)
      const plannerStart = Date.now();
      const queryPlan =
        body.useAiPlanner !== false && activeByok
          ? await planSearchQueries(
              prompt,
              lens,
              activeByok.apiKey,
              activeByok.plannerModel,
              activeByok.provider,
              activeByok.baseUrl,
            )
          : buildDeterministicQueryPlan(prompt, lens);
      const plannerMs = Date.now() - plannerStart;

      const isHybridDefer =
        validatedClientHandledSources.length > 0 &&
        (!activeByok || Boolean(body.deferSynthesis));

      // 2. Federated Search
      const searchResult = await runFederatedSearch({
        queryPlan,
        lens,
        enabledSources: effectiveEnabledSources,
        excludeSources: validatedClientHandledSources,
        courtlistenerToken,
        freeWebConfig,
        speedMode: effectiveSpeedMode,
        deferPostProcessing: isHybridDefer,
      });

      const {
        records,
        sourceStatuses,
        warnings,
        filteredOutCount,
        precisionNote,
        sweepDurationMs,
        cacheHits,
        rawCounts,
      } = searchResult;

      // 3. Deterministic Cross-Source Connection Graph & Zero-Cost Evidence Digest
      // On hybrid browser-direct requests, the client merges all sources and computes these once.
      const graph = isHybridDefer
        ? { entities: [], edges: [] }
        : buildConnectionGraph(records, prompt);
      const deterministicDigest = isHybridDefer
        ? undefined
        : buildDeterministicDigest({
            prompt,
            lens,
            mode: workspaceMode,
            records,
            graph,
            sourceStatuses,
          });
      const deterministicRabbitHoles = isHybridDefer
        ? []
        : generateDeterministicRabbitHoles(prompt, graph, records);

      // 4. Optional BYOK AI Synthesis ($0 server AI cost; runs only with user's key)
      const wantsAiSynthesis = Boolean(
        body.useAiSynthesis !== false &&
          activeByok &&
          (records.length > 0 || isHybridDefer),
      );
      let synthesis: InvestigationSynthesis | undefined;
      let synthesisPending = false;

      if (wantsAiSynthesis && activeByok) {
        if (isHybridDefer && body.deferSynthesis) {
          synthesisPending = true;
        } else if (body.deferSynthesis) {
          const cachedSynth = getCachedSynthesisForRecords(
            prompt,
            lens,
            activeByok.briefModel,
            records,
            activeByok.provider,
            activeByok.apiKey,
            activeByok.baseUrl,
          );
          if (cachedSynth) {
            synthesis = cachedSynth;
          } else {
            synthesisPending = true;
          }
        } else {
          const synthResult = await synthesizeInvestigation({
            prompt,
            lens,
            records,
            graph,
            apiKey: activeByok.apiKey,
            provider: activeByok.provider,
            baseUrl: activeByok.baseUrl,
            model: activeByok.briefModel,
          });
          synthesis = synthResult.synthesis;
          if (synthResult.warning) {
            warnings.push(synthResult.warning);
          }
        }
      }

      // 5. Curated Deep Vault Launchers
      const deepLinks = buildDeepLinks(prompt, lens);

      return {
        queryPlan,
        records,
        sourceStatuses,
        graph,
        synthesis,
        deterministicDigest,
        workspaceMode,
        synthesisPending,
        deterministicRabbitHoles,
        deepLinks,
        warnings,
        filteredOutCount,
        precisionNote,
        serverRawCounts: rawCounts,
        timing: {
          totalMs: Date.now() - reqStart,
          plannerMs,
          sweepMs: sweepDurationMs,
          cacheHits,
          speedMode: effectiveSpeedMode,
        },
        generatedAt: new Date().toISOString(),
      };
    };

    const payload =
      isSweepCacheEligible && sweepCacheKey
        ? await runSingleFlight('sweep', sweepCacheKey, async () => {
            const fresh = await executeSearchPipeline();
            const priorityIds = new Set(
              getPrioritySourcesForTarget(detectOsintTarget(prompt, { lens })),
            );
            const hasDegradedPriority = fresh.sourceStatuses.some(
              (st) =>
                priorityIds.has(st.sourceId) &&
                (st.status === 'error' ||
                  Boolean(
                    st.message &&
                      /Timed out|Auto-paused|rate-limited|busy/i.test(
                        st.message,
                      ),
                  )),
            );
            if (!hasDegradedPriority && fresh.records.length > 0) {
              setCachedSweepResponse(sweepCacheKey, fresh);
            }
            return fresh;
          })
        : await executeSearchPipeline();

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Investigation search failed',
      },
      { status: 500 },
    );
  }
}
