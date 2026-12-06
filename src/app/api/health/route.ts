import { NextRequest, NextResponse } from 'next/server';
import { isServerWebSearchConfigured } from '@/lib/connectors/freeWeb';

export const dynamic = 'force-dynamic';

const PROBE_CACHE_TTL_MS = 15_000;
let cachedProbe: { url: string; reachable: boolean; expiresAt: number } | null = null;
let inflightProbe: Promise<boolean> | null = null;

async function probeSearxng(searxngUrl: string): Promise<boolean> {
  const now = Date.now();
  if (cachedProbe && cachedProbe.url === searxngUrl && cachedProbe.expiresAt > now) {
    return cachedProbe.reachable;
  }
  if (inflightProbe) return inflightProbe;

  inflightProbe = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`${searxngUrl.replace(/\/+$/, '')}/`, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'manual',
      });
      const reachable = res.ok;
      cachedProbe = { url: searxngUrl, reachable, expiresAt: Date.now() + PROBE_CACHE_TTL_MS };
      return reachable;
    } catch {
      cachedProbe = { url: searxngUrl, reachable: false, expiresAt: Date.now() + PROBE_CACHE_TTL_MS };
      return false;
    } finally {
      clearTimeout(timer);
      inflightProbe = null;
    }
  })();

  return inflightProbe;
}

export async function GET(req: NextRequest) {
  const searxngUrl = process.env.SEARXNG_URL?.trim() || '';
  const webConfigured = isServerWebSearchConfigured();

  let searxngReachable: boolean | undefined;
  if (req.nextUrl.searchParams.get('probe') === '1' && searxngUrl) {
    searxngReachable = await probeSearxng(searxngUrl);
  }

  return NextResponse.json({
    ok: true,
    status: 'healthy',
    webConfigured,
    ...(typeof searxngReachable === 'boolean' ? { searxngReachable } : {}),
    timestamp: new Date().toISOString(),
  });
}
