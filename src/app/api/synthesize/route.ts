import { NextRequest, NextResponse } from 'next/server';
import {
  getCachedSynthesisForRecords,
  resolveByokAiFromRequest,
  synthesizeInvestigation,
} from '@/lib/nanogpt';
import { normalizeLens } from '@/lib/modes';
import { checkSynthesizeRateLimit } from '@/lib/rateLimit';
import { clampText, sanitizeExternalUrl } from '@/lib/security';
import {
  ConnectionGraph,
  SearchLens,
  SearchRecord,
} from '@/types/search';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_PROMPT_LENGTH = 500;
const MAX_SYNTH_RECORDS = 25;

interface SynthesizeRequestBody {
  prompt?: string;
  lens?: SearchLens;
  records?: SearchRecord[];
  graph?: ConnectionGraph;
  model?: string;
  bypassCache?: boolean;
}

function sanitizeRecordsForSynthesis(
  raw: SearchRecord[],
  fallbackLens: SearchLens,
): SearchRecord[] {
  return raw.slice(0, MAX_SYNTH_RECORDS).map((r, idx) => ({
    id: clampText(r.id, 120) || `rec-${idx}`,
    sourceId: r.sourceId,
    sourceName: clampText(r.sourceName, 80) || 'Source',
    tier: r.tier,
    lens: r.lens || fallbackLens,
    title: clampText(r.title, 240) || 'Untitled',
    url: sanitizeExternalUrl(r.url) || 'https://example.invalid',
    snippet: clampText(r.snippet, 360),
    date: r.date ? clampText(r.date, 40) : undefined,
    authors: Array.isArray(r.authors)
      ? r.authors.slice(0, 6).map((a) => clampText(a, 80)).filter(Boolean)
      : [],
    tags: Array.isArray(r.tags)
      ? r.tags.slice(0, 8).map((t) => clampText(t, 48)).filter(Boolean)
      : [],
    rawEntities: Array.isArray(r.rawEntities)
      ? r.rawEntities.slice(0, 10).map((e) => clampText(e, 80)).filter(Boolean)
      : [],
    relevanceScore:
      typeof r.relevanceScore === 'number' ? r.relevanceScore : undefined,
  }));
}

export async function POST(req: NextRequest) {
  const start = Date.now();
  try {
    const rl = checkSynthesizeRateLimit(req);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Synthesis rate limit reached (${rl.limit} per 10 min). Try again in ${rl.retryAfterSec}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rl.retryAfterSec) },
        },
      );
    }

    const body = (await req.json()) as SynthesizeRequestBody;
    const prompt = clampText(body.prompt, MAX_PROMPT_LENGTH + 1);
    if (!prompt || !Array.isArray(body.records) || body.records.length === 0) {
      return NextResponse.json(
        { error: 'Prompt and non-empty records array are required' },
        { status: 400 },
      );
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      return NextResponse.json(
        { error: `Prompt must be ${MAX_PROMPT_LENGTH} characters or less.` },
        { status: 400 },
      );
    }

    const byok = resolveByokAiFromRequest(req, body.model);
    if (!byok.apiKey) {
      return NextResponse.json(
        {
          error:
            'Add your own AI provider API key in Settings to generate AI Briefs.',
          code: 'BYOK_KEY_REQUIRED',
        },
        { status: 400 },
      );
    }
    if (!byok.ok) {
      return NextResponse.json({ error: byok.reason }, { status: 400 });
    }

    const lens: SearchLens = normalizeLens(body.lens);

    const sanitizedRecords = sanitizeRecordsForSynthesis(body.records, lens);
    const bypassCache = Boolean(body.bypassCache);

    const cached = bypassCache
      ? null
      : getCachedSynthesisForRecords(
          prompt,
          lens,
          byok.briefModel,
          sanitizedRecords,
          byok.provider,
          byok.apiKey,
          byok.baseUrl,
        );
    if (cached) {
      return NextResponse.json({
        synthesis: cached,
        warning: undefined,
        durationMs: Date.now() - start,
        cached: true,
      });
    }

    const graph: ConnectionGraph = {
      entities: Array.isArray(body.graph?.entities)
        ? body.graph.entities.slice(0, 20)
        : [],
      edges: Array.isArray(body.graph?.edges)
        ? body.graph.edges.slice(0, 40)
        : [],
    };

    const result = await synthesizeInvestigation({
      prompt,
      lens,
      records: sanitizedRecords,
      graph,
      apiKey: byok.apiKey,
      provider: byok.provider,
      baseUrl: byok.baseUrl,
      model: byok.briefModel,
      signal: req.signal,
      bypassCache,
    });

    return NextResponse.json({
      synthesis: result.synthesis,
      warning: result.warning,
      durationMs: Date.now() - start,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Synthesis failed',
      },
      { status: 500 },
    );
  }
}
