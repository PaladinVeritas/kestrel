import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import type { NextRequest } from 'next/server';
import {
  AiProviderId,
  ConnectionGraph,
  FactCheckItem,
  FactCheckVerdict,
  HiddenConnection,
  InvestigationSynthesis,
  NanoGptModelInfo,
  QueryPlan,
  RabbitHole,
  SearchLens,
  SearchRecord,
} from '@/types/search';

import {
  DEFAULT_BRIEF_MODEL,
  DEFAULT_PLANNER_MODEL,
} from '@/lib/sourcesMeta';
import {
  AI_PROVIDER_PRESETS,
  detectProviderFromKeyPrefix,
  normalizeAiProvider,
  resolveByokAiEndpoint,
} from '@/lib/aiProviders';
import { detectOsintTarget } from '@/lib/osintDetect';
import {
  buildSynthesisCacheKey,
  getCachedSynthesis,
  setCachedSynthesis,
} from '@/lib/searchCache';
import { composeAbortSignal } from '@/lib/connectors/http';
import { buildDeterministicQueryPlan } from '@/lib/queryPlan';
import { isDisallowedHostname } from '@/lib/security';

export { buildDeterministicQueryPlan };

const NANOGPT_BASE_URL = 'https://api.nano-gpt.com/api/v1';
const NANOGPT_SUB_MODELS_URL =
  'https://nano-gpt.com/api/subscription/v1/models';

// The URL-string check in resolveByokAiEndpoint can't see what a custom hostname
// resolves to, so re-check the resolved addresses before any custom fetch.
async function assertCustomHostIsPublic(baseUrl: string): Promise<void> {
  const host = new URL(baseUrl).hostname;
  const addresses = await lookup(host, { all: true, verbatim: true });
  if (
    addresses.length === 0 ||
    addresses.some((entry) => isDisallowedHostname(entry.address))
  ) {
    throw new Error('Custom AI host resolves to a private or internal address');
  }
}

export function resolveByokAiFromRequest(
  req: NextRequest,
  requestedModel?: string,
):
  | {
      ok: true;
      apiKey: string;
      provider: AiProviderId;
      baseUrl: string;
      briefModel: string;
      plannerModel: string;
    }
  | {
      ok: false;
      reason: string;
      apiKey: string;
      provider: AiProviderId;
      briefModel: string;
      plannerModel: string;
    } {
  const aiKey =
    req.headers.get('x-ai-key')?.trim() ||
    req.headers.get('x-nanogpt-key')?.trim() ||
    '';

  const rawProvider = req.headers.get('x-ai-provider')?.trim();
  const detectedFromKey = detectProviderFromKeyPrefix(aiKey);
  let provider: AiProviderId = rawProvider
    ? normalizeAiProvider(rawProvider)
    : detectedFromKey ?? 'openrouter';

  // Auto-correct unambiguous key prefixes (e.g. sk-nano-... pasted while dropdown defaulted to openrouter)
  if (provider !== 'custom' && detectedFromKey && detectedFromKey !== provider) {
    provider = detectedFromKey;
  }

  const customBaseUrl = req.headers.get('x-ai-base-url')?.trim() || '';
  const preset = AI_PROVIDER_PRESETS[provider];
  const rawRequested = requestedModel?.trim() || '';
  const isWrongOpenRouterDefault =
    provider !== 'openrouter' &&
    rawRequested === AI_PROVIDER_PRESETS.openrouter.defaultModel;
  const briefModel =
    rawRequested && !isWrongOpenRouterDefault
      ? rawRequested
      : preset.defaultModel || DEFAULT_BRIEF_MODEL;
  const plannerModel =
    provider === 'nanogpt' ? DEFAULT_PLANNER_MODEL : briefModel;

  const endpoint = resolveByokAiEndpoint(provider, customBaseUrl);
  if (!endpoint.ok) {
    return {
      ok: false,
      reason: endpoint.reason,
      apiKey: aiKey,
      provider,
      briefModel,
      plannerModel,
    };
  }

  return {
    ok: true,
    apiKey: aiKey,
    provider: endpoint.provider,
    baseUrl: endpoint.baseUrl,
    briefModel,
    plannerModel,
  };
}

export function extractJsonObject<T>(rawText: string): T | null {
  if (!rawText) return null;
  let cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

async function callOpenAiCompatibleChat(options: {
  apiKey: string;
  provider?: AiProviderId;
  baseUrl?: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { signal, cleanup } = composeAbortSignal(
    options.timeoutMs ?? 18000,
    options.signal,
  );

  try {
    const provider = options.provider ?? detectProviderFromKeyPrefix(options.apiKey) ?? 'openrouter';
    const resolvedBase =
      options.baseUrl?.trim().replace(/\/+$/, '') ||
      AI_PROVIDER_PRESETS[provider]?.baseUrl ||
      NANOGPT_BASE_URL;
    const isOpenRouter =
      provider === 'openrouter' ||
      resolvedBase.toLowerCase().includes('openrouter.ai');
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (provider === 'custom') await assertCustomHostIsPublic(resolvedBase);

    const response = await fetch(`${resolvedBase}/chat/completions`, {
      redirect: 'manual',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
        ...(isOpenRouter
          ? {
              ...(siteUrl ? { 'HTTP-Referer': siteUrl } : {}),
              'X-Title': 'Kestrel',
            }
          : {}),
      },
      body: JSON.stringify({
        model: options.model,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 1100,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
      }),
      signal,
    });

    if (!response.ok) {
      throw new Error(`AI API HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  } finally {
    cleanup();
  }
}

export async function fetchProviderModels(options: {
  apiKey: string;
  provider: AiProviderId;
  baseUrl: string;
  scope?: 'subscription' | 'all';
}): Promise<NanoGptModelInfo[]> {
  const { apiKey, provider, baseUrl, scope = 'subscription' } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  const url =
    provider === 'nanogpt' && scope === 'subscription'
      ? NANOGPT_SUB_MODELS_URL
      : `${baseUrl.replace(/\/+$/, '')}/models`;

  try {
    if (provider === 'custom') await assertCustomHostIsPublic(url);
    const response = await fetch(url, {
      redirect: 'manual',
      headers: apiKey.trim()
        ? { Authorization: `Bearer ${apiKey.trim()}` }
        : {},
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`Provider /models HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      data?: Array<{ id: string; name?: string; owned_by?: string }>;
    };

    const models = (payload.data ?? [])
      .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
      .map((m) => ({
        id: m.id,
        name: m.name || m.id,
        owned_by: m.owned_by,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    return models;
  } finally {
    clearTimeout(timer);
  }
}

interface RawAiPlan {
  coreQuery?: string;
  esotericQuery?: string;
  primaryQuery?: string;
  angles?: string[];
}

const NL_QUESTION_START_REGEX =
  /^(who|what|why|how|when|where|explain|tell me|connections? between|relationship between|history of|did|does|is|are|was|were)\b/i;

/**
 * Returns true only for longer natural-language questions that meaningfully benefit
 * from LLM keyword decomposition. Concise direct queries run in 0ms deterministically.
 */
export function shouldUseAiPlanner(prompt: string, lens: SearchLens): boolean {
  const clean = prompt.trim();
  if (!clean) return false;
  if (detectOsintTarget(clean, { lens })) return false;

  const tokens = clean.split(/\s+/).filter(Boolean);
  if (
    tokens.length <= 5 &&
    !NL_QUESTION_START_REGEX.test(clean) &&
    !clean.includes('?')
  ) {
    return false;
  }

  return true;
}

export async function planSearchQueries(
  prompt: string,
  lens: SearchLens,
  apiKey?: string,
  model?: string,
  provider?: AiProviderId,
  baseUrl?: string,
): Promise<QueryPlan> {
  const fallback = buildDeterministicQueryPlan(prompt, lens);
  if (!shouldUseAiPlanner(prompt, lens)) return fallback;
  if (!apiKey?.trim()) return fallback;

  const chosenModel = model?.trim() || DEFAULT_PLANNER_MODEL;

  try {
    const content = await callOpenAiCompatibleChat({
      apiKey: apiKey.trim(),
      provider,
      baseUrl,
      model: chosenModel,
      timeoutMs: 4500,
      maxTokens: 160,
      systemPrompt:
        'You are an investigative archive search strategist. Convert a user research prompt into concise keyword queries tailored to archival, video, & FOIA search engines (2-6 precise keywords — NOT full sentences). STRICT RULE: Preserve exact version numbers, dates, Roman numerals, and proper qualifiers literally (e.g., keep "GTA 6" or "GTA VI", never drop "6" or broaden to "GTA" or "GTA 5"). Return ONLY valid JSON with keys: "coreQuery", "esotericQuery", "primaryQuery", "angles" (array of 2-3 short strings explaining what aliases/archives to probe).',
      userPrompt: `User prompt: "${prompt}"\nActive lens: ${lens}`,
    });

    const parsed = extractJsonObject<RawAiPlan>(content);
    if (!parsed || !parsed.coreQuery?.trim()) {
      return fallback;
    }

    return {
      originalPrompt: prompt,
      coreQuery: parsed.coreQuery.trim(),
      esotericQuery: parsed.esotericQuery?.trim() || parsed.coreQuery.trim(),
      primaryQuery: parsed.primaryQuery?.trim() || parsed.coreQuery.trim(),
      angles: Array.isArray(parsed.angles)
        ? parsed.angles.filter((a): a is string => typeof a === 'string').slice(0, 4)
        : fallback.angles,
      usedAi: true,
    };
  } catch {
    return fallback;
  }
}

interface RawAiSynthesis {
  brief?: string;
  factChecks?: Array<{
    claim?: string;
    verdict?: string;
    explanation?: string;
    citationIndices?: number[];
  }>;
  hiddenConnections?: Array<{
    label?: string;
    insight?: string;
    citationIndices?: number[];
  }>;
  rabbitHoles?: Array<{
    title?: string;
    query?: string;
    reason?: string;
    recommendedLens?: string;
  }>;
}

const VALID_VERDICTS = new Set<FactCheckVerdict>([
  'corroborated',
  'mixed',
  'lore_only',
  'insufficient',
]);

const VALID_LENSES = new Set<SearchLens>(['all', 'osint', 'primary', 'deep']);

function sanitizeCitations(
  indices: unknown,
  maxIndex: number,
): number[] {
  if (!Array.isArray(indices)) return [];
  const clean: number[] = [];
  for (const val of indices) {
    const n = typeof val === 'number' ? Math.trunc(val) : Number(val);
    if (Number.isInteger(n) && n >= 1 && n <= maxIndex && !clean.includes(n)) {
      clean.push(n);
    }
  }
  return clean.slice(0, 6);
}

// Cached briefs are scoped to the caller's key + endpoint so one visitor's
// header can't read briefs generated (and paid for) with someone else's key.
function buildAiCacheScope(
  provider: AiProviderId,
  model: string,
  apiKey: string,
  baseUrl: string,
): string {
  const owner = createHash('sha256')
    .update(`${apiKey.trim()}|${baseUrl.trim()}`)
    .digest('hex')
    .slice(0, 16);
  return `${provider}:${model}:${owner}`;
}

export function getCachedSynthesisForRecords(
  prompt: string,
  lens: SearchLens,
  model: string | undefined,
  records: SearchRecord[],
  provider: AiProviderId,
  apiKey: string,
  baseUrl: string,
): InvestigationSynthesis | null {
  if (records.length === 0) return null;
  const chosenModel = model?.trim() || DEFAULT_BRIEF_MODEL;
  const cacheModelKey = buildAiCacheScope(provider, chosenModel, apiKey, baseUrl);
  const cacheKey = buildSynthesisCacheKey(
    prompt,
    lens,
    cacheModelKey,
    records.slice(0, 12).map((r) => r.id),
  );
  return getCachedSynthesis(cacheKey);
}

export async function synthesizeInvestigation(options: {
  prompt: string;
  lens: SearchLens;
  records: SearchRecord[];
  graph: ConnectionGraph;
  apiKey?: string;
  provider?: AiProviderId;
  baseUrl?: string;
  model?: string;
  signal?: AbortSignal;
  bypassCache?: boolean;
}): Promise<{ synthesis?: InvestigationSynthesis; warning?: string }> {
  const {
    prompt,
    lens,
    records,
    graph,
    apiKey,
    provider,
    baseUrl,
    model,
    signal,
    bypassCache,
  } = options;
  if (!apiKey?.trim() || records.length === 0) {
    return {};
  }

  const resolvedProvider = provider ?? detectProviderFromKeyPrefix(apiKey) ?? 'openrouter';
  const chosenModel = model?.trim() || DEFAULT_BRIEF_MODEL;
  const cacheModelKey = buildAiCacheScope(
    resolvedProvider,
    chosenModel,
    apiKey,
    baseUrl ?? '',
  );
  const dossierRecords = records.slice(0, 12);
  const cacheKey = buildSynthesisCacheKey(
    prompt,
    lens,
    cacheModelKey,
    dossierRecords.map((r) => r.id),
  );

  if (!bypassCache) {
    const cached = getCachedSynthesis(cacheKey);
    if (cached) {
      return { synthesis: cached };
    }
  }

  const dossierLines = dossierRecords
    .map((r, i) => {
      const idx = i + 1;
      const meta = [r.sourceName, r.tier, r.date || 'undated'].join(' | ');
      const authors = r.authors.length ? ` | By: ${r.authors.join(', ')}` : '';
      const shortSnippet =
        r.snippet.length > 200 ? `${r.snippet.slice(0, 199).trimEnd()}…` : r.snippet;
      return `[${idx}] (${meta}${authors}) ${r.title}\n    ${shortSnippet}`;
    })
    .join('\n');

  const bridgeLines = graph.entities
    .slice(0, 10)
    .map(
      (e) =>
        `- ${e.name} (${e.kind}, spans ${e.sourceCount} sources / ${e.recordIds.length} records)`,
    )
    .join('\n');

  const isReasoningModel = /:thinking|reasoner|-r1\b|\bo4\b|\bo3\b|\bqwq\b/i.test(
    chosenModel,
  );

  try {
    const content = await callOpenAiCompatibleChat({
      apiKey: apiKey.trim(),
      provider: resolvedProvider,
      baseUrl,
      model: chosenModel,
      timeoutMs: 55000,
      maxTokens: isReasoningModel ? 3800 : 2200,
      signal,
      systemPrompt: `You are a rigorous investigative research analyst assisting a modern internet detective.
CRITICAL GROUNDING RULES:
1. Base EVERY statement strictly on the numbered retrieved records [1]..[${dossierRecords.length}] below. Never invent facts, documents, or URLs not present in the retrieved records.
2. Clearly distinguish primary/registry evidence (FOIA, courts, LittleSis, GLEIF, RDAP/DNS) from community leads (Reddit, Hacker News, Stack Exchange) and unverified esoteric or speculative claims.
3. Every factCheck and hiddenConnection MUST include valid integer citationIndices from 1 to ${dossierRecords.length}.
4. Return ONLY valid JSON matching this schema:
{
  "brief": "2-4 calm, dense sentences summarizing what the retrieved archives actually establish and where gaps exist, using inline [1], [2] citations.",
  "factChecks": [
    {
      "claim": "Specific historical, institutional, or esoteric claim tied to the topic",
      "verdict": "corroborated" | "mixed" | "lore_only" | "insufficient",
      "explanation": "1-2 sentences citing what retrieved records show",
      "citationIndices": [1, 3]
    }
  ],
  "hiddenConnections": [
    {
      "label": "Short connection title",
      "insight": "1-2 sentences pointing out an interesting cross-source overlap (person, org, archive, or date)",
      "citationIndices": [2, 5]
    }
  ],
  "rabbitHoles": [
    {
      "title": "Short clickable lead title",
      "query": "2-5 search keywords for the next step",
      "reason": "1 sentence explaining why this lead is worth pulling",
      "recommendedLens": "all" | "osint" | "primary" | "deep"
    }
  ]
}`,
      userPrompt: `Investigation prompt: "${prompt}"
Lens: ${lens}

Deterministic cross-source Bridge Entities detected:
${bridgeLines || '(None above threshold)'}

Retrieved Archive Dossier:
${dossierLines}`,
    });

    const parsed = extractJsonObject<RawAiSynthesis>(content);
    if (!parsed || !parsed.brief?.trim()) {
      return {
        warning: `BYOK AI (${chosenModel}) returned an unparseable synthesis response; showing Evidence Digest instead.`,
      };
    }

    const factChecks: FactCheckItem[] = (parsed.factChecks ?? [])
      .filter((fc) => fc.claim && fc.explanation)
      .slice(0, 5)
      .map((fc) => ({
        claim: fc.claim!.trim(),
        verdict: VALID_VERDICTS.has(fc.verdict as FactCheckVerdict)
          ? (fc.verdict as FactCheckVerdict)
          : 'insufficient',
        explanation: fc.explanation!.trim(),
        citationIndices: sanitizeCitations(fc.citationIndices, dossierRecords.length),
      }));

    const hiddenConnections: HiddenConnection[] = (parsed.hiddenConnections ?? [])
      .filter((hc) => hc.label && hc.insight)
      .slice(0, 4)
      .map((hc) => ({
        label: hc.label!.trim(),
        insight: hc.insight!.trim(),
        citationIndices: sanitizeCitations(hc.citationIndices, dossierRecords.length),
      }));

    const rabbitHoles: RabbitHole[] = (parsed.rabbitHoles ?? [])
      .filter((rh) => rh.title && rh.query && rh.reason)
      .slice(0, 5)
      .map((rh) => ({
        title: rh.title!.trim(),
        query: rh.query!.trim(),
        reason: rh.reason!.trim(),
        recommendedLens: VALID_LENSES.has(rh.recommendedLens as SearchLens)
          ? (rh.recommendedLens as SearchLens)
          : 'all',
      }));

    const synthesis: InvestigationSynthesis = {
      brief: parsed.brief.trim(),
      factChecks,
      hiddenConnections,
      rabbitHoles,
      modelUsed: chosenModel,
    };
    setCachedSynthesis(cacheKey, synthesis);

    return { synthesis };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      warning: `BYOK AI synthesis unavailable (${msg}); showing Evidence Digest.`,
    };
  }
}
