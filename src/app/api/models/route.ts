import { NextRequest, NextResponse } from 'next/server';
import {
  fetchProviderModels,
  resolveByokAiFromRequest,
} from '@/lib/nanogpt';
import { checkModelsRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = checkModelsRateLimit(req);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Model list limit reached. Try again in ${rl.retryAfterSec}s.`, models: [] },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  try {
    let scope: 'subscription' | 'all' = 'subscription';
    try {
      const body = (await req.json()) as { scope?: string };
      if (body?.scope === 'all') scope = 'all';
    } catch {
      // Empty body defaults to subscription catalog
    }

    const byok = resolveByokAiFromRequest(req);
    if (!byok.apiKey) {
      return NextResponse.json(
        {
          error: 'Add your AI provider API key in Settings to browse models.',
          models: [],
        },
        { status: 400 },
      );
    }
    if (!byok.ok) {
      return NextResponse.json(
        {
          error: byok.reason,
          models: [],
        },
        { status: 400 },
      );
    }

    const models = await fetchProviderModels({
      apiKey: byok.apiKey,
      provider: byok.provider,
      baseUrl: byok.baseUrl,
      scope,
    });
    return NextResponse.json({
      models,
      provider: byok.provider,
      scope,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to fetch model list',
          models: [],
      },
      { status: 502 },
    );
  }
}
