import { NextRequest, NextResponse } from 'next/server';
import { isServerWebSearchConfigured } from '@/lib/connectors/freeWeb';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const searxngUrl = process.env.SEARXNG_URL?.trim() || '';
  const webConfigured = isServerWebSearchConfigured();

  let searxngReachable: boolean | undefined;
  if (req.nextUrl.searchParams.get('probe') === '1' && searxngUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${searxngUrl.replace(/\/+$/, '')}/`, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      searxngReachable = res.ok;
    } catch {
      searxngReachable = false;
    }
  }

  return NextResponse.json({
    ok: true,
    status: 'healthy',
    webConfigured,
    ...(typeof searxngReachable === 'boolean' ? { searxngReachable } : {}),
    timestamp: new Date().toISOString(),
  });
}
