import { NextRequest, NextResponse } from 'next/server';
import { lookupWaybackUrlSnapshots } from '@/lib/connectors/gdeltWayback';
import { checkWaybackRateLimit } from '@/lib/rateLimit';
import {
  getCachedWaybackUrl,
  runSingleFlight,
  setCachedWaybackUrl,
  tryAcquireOutboundSlot,
} from '@/lib/searchCache';
import { validateSafeOutboundUrl } from '@/lib/security';

export const dynamic = 'force-dynamic';

const MAX_URL_LENGTH = 1000;

function normalizeWaybackCacheKey(validUrl: string): string {
  try {
    const parsed = new URL(validUrl);
    return `${parsed.hostname.toLowerCase()}${parsed.pathname}${parsed.search}`;
  } catch {
    return validUrl.trim().toLowerCase();
  }
}

export async function GET(req: NextRequest) {
  const rl = checkWaybackRateLimit(req);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Wayback lookup limit reached (${rl.limit} checks per 10 min). Try again in ${rl.retryAfterSec}s.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSec) },
      },
    );
  }

  const rawUrl = req.nextUrl.searchParams.get('url')?.trim() || '';
  if (!rawUrl || rawUrl.length > MAX_URL_LENGTH) {
    return NextResponse.json(
      { error: `Valid URL parameter required (<= ${MAX_URL_LENGTH} chars).` },
      { status: 400 },
    );
  }

  const safeCheck = validateSafeOutboundUrl(rawUrl, { allowLocalDev: false });
  if (!safeCheck.ok) {
    return NextResponse.json(
      { error: safeCheck.reason || 'Disallowed target URL' },
      { status: 400 },
    );
  }

  const targetUrl = safeCheck.url;
  const cacheKey = normalizeWaybackCacheKey(targetUrl);
  const cached = getCachedWaybackUrl(cacheKey);
  if (cached) {
    return NextResponse.json({
      ...cached,
      cached: true,
    });
  }

  try {
    const result = await runSingleFlight('wayback', cacheKey, async () => {
      const slot = tryAcquireOutboundSlot('wayback');
      if (!slot.ok) {
        return {
          targetUrl,
          snapshots: [],
          calendarUrl: `https://web.archive.org/web/*/${targetUrl}`,
          throttled: true,
          message:
            'Wayback CDX busy — open Wayback Calendar directly or retry in a moment.',
        };
      }

      try {
        const fresh = await lookupWaybackUrlSnapshots(targetUrl);
        setCachedWaybackUrl(cacheKey, fresh);
        return fresh;
      } finally {
        slot.release();
      }
    });

    return NextResponse.json({
      ...result,
      cached: false,
    });
  } catch (err) {
    return NextResponse.json({
      targetUrl,
      snapshots: [],
      calendarUrl: `https://web.archive.org/web/*/${targetUrl}`,
      message:
        err instanceof Error
          ? `Wayback CDX unavailable (${err.message}). Try Calendar directly.`
          : 'Wayback CDX unavailable right now. Try Calendar directly.',
      cached: false,
    });
  }
}
