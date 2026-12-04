import type { NextRequest } from 'next/server';

const WINDOW_10M_MS = 10 * 60 * 1000;
const WINDOW_15M_MS = 15 * 60 * 1000;

export type RateLimitBucket =
  | 'search'
  | 'synthesize'
  | 'wayback'
  | 'models';

interface RateLimitStore {
  hitsByBucketAndKey: Map<string, number[]>;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __darkSearchRateLimitV2?: RateLimitStore;
};

const store: RateLimitStore =
  globalForRateLimit.__darkSearchRateLimitV2 ??
  (globalForRateLimit.__darkSearchRateLimitV2 = {
    hitsByBucketAndKey: new Map<string, number[]>(),
  });

function parseEnvLimit(
  raw: string | undefined,
  fallback: number,
): number {
  const cleaned = raw?.trim();
  if (cleaned !== undefined && cleaned !== '') {
    const parsed = Number.parseInt(cleaned, 10);
    if (Number.isFinite(parsed)) {
      return parsed > 0 ? parsed : 0;
    }
  }
  return fallback;
}

export function resolveSearchRateLimit(): number {
  const defaultLimit = process.env.NODE_ENV === 'production' ? 30 : 0;
  return parseEnvLimit(process.env.SEARCH_RATE_LIMIT_PER_10M, defaultLimit);
}

export function resolveSynthesizeRateLimit(): number {
  const defaultLimit = process.env.NODE_ENV === 'production' ? 15 : 0;
  return parseEnvLimit(process.env.SYNTH_RATE_LIMIT_PER_10M, defaultLimit);
}

export function resolveWaybackRateLimit(): number {
  const defaultLimit = process.env.NODE_ENV === 'production' ? 12 : 0;
  return parseEnvLimit(process.env.WAYBACK_RATE_LIMIT_PER_10M, defaultLimit);
}

function resolveModelsRateLimit(): number {
  const defaultLimit = process.env.NODE_ENV === 'production' ? 20 : 0;
  return parseEnvLimit(process.env.MODELS_RATE_LIMIT_PER_10M, defaultLimit);
}

// Only X-Real-IP is trusted: Caddy (see Caddyfile) overwrites it with the
// client IP it resolved, honouring CF-Connecting-IP only from Cloudflare's
// ranges. Client-sent CF-Connecting-IP / X-Forwarded-For are spoofable. Without
// Caddy in front, every request shares the 'local' bucket (fails closed).
export function getClientIp(req: NextRequest): string {
  return req.headers.get('x-real-ip')?.trim() || 'local';
}

export function checkRateLimitForBucket(
  bucket: RateLimitBucket,
  key: string,
  options: {
    limit: number;
    windowMs?: number;
    now?: number;
    recordHit?: boolean;
  },
): {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
} {
  const limit = Math.max(0, Math.trunc(options.limit));
  const windowMs = options.windowMs ?? WINDOW_10M_MS;
  const now = options.now ?? Date.now();
  const recordHit = options.recordHit !== false;

  if (limit <= 0) {
    return { allowed: true, limit: 0, remaining: Infinity, retryAfterSec: 0 };
  }

  const mapKey = `${bucket}:${key}`;
  const cutoff = now - windowMs;
  const existing = (store.hitsByBucketAndKey.get(mapKey) ?? []).filter(
    (ts) => ts > cutoff,
  );

  if (existing.length >= limit) {
    store.hitsByBucketAndKey.set(mapKey, existing);
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000),
    );
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSec,
    };
  }

  if (recordHit) {
    existing.push(now);
    store.hitsByBucketAndKey.set(mapKey, existing);
  }

  if (store.hitsByBucketAndKey.size > 1000) {
    for (const [k, timestamps] of store.hitsByBucketAndKey.entries()) {
      const fresh = timestamps.filter((ts) => ts > now - WINDOW_15M_MS);
      if (fresh.length === 0) {
        store.hitsByBucketAndKey.delete(k);
      } else {
        store.hitsByBucketAndKey.set(k, fresh);
      }
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.length),
    retryAfterSec: 0,
  };
}

export function checkSearchRateLimitForKey(
  key: string,
  now = Date.now(),
  limitOverride?: number,
) {
  return checkRateLimitForBucket('search', key, {
    limit:
      typeof limitOverride === 'number'
        ? limitOverride
        : resolveSearchRateLimit(),
    windowMs: WINDOW_10M_MS,
    now,
  });
}

export function checkSearchRateLimit(req: NextRequest) {
  return checkSearchRateLimitForKey(getClientIp(req));
}

export function checkSynthesizeRateLimit(req: NextRequest) {
  return checkRateLimitForBucket('synthesize', getClientIp(req), {
    limit: resolveSynthesizeRateLimit(),
    windowMs: WINDOW_10M_MS,
  });
}

export function checkWaybackRateLimit(req: NextRequest) {
  return checkRateLimitForBucket('wayback', getClientIp(req), {
    limit: resolveWaybackRateLimit(),
    windowMs: WINDOW_10M_MS,
  });
}

export function checkModelsRateLimit(req: NextRequest) {
  return checkRateLimitForBucket('models', getClientIp(req), {
    limit: resolveModelsRateLimit(),
    windowMs: WINDOW_10M_MS,
  });
}
