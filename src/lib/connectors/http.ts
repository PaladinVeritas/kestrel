export const RESEARCH_USER_AGENT =
  'DarkSearchResearch/1.0 (local-research@darksearch.local)';

type UpstreamFetch = (url: string, init?: RequestInit) => Promise<Response>;

// Browser-only override: while the local relay is connected, connectors fetch
// through it. Module state is per-process on the server, so it stays unset there.
let browserTransport: UpstreamFetch | null = null;

export function setUpstreamTransport(transport: UpstreamFetch | null): void {
  if (typeof window === 'undefined') return;
  browserTransport = transport;
}

export function upstreamFetch(url: string, init?: RequestInit): Promise<Response> {
  return browserTransport ? browserTransport(url, init) : fetch(url, init);
}

export interface ConnectorRunContext {
  signal?: AbortSignal;
  thorough?: boolean;
}

export function resolveTimeoutMs(
  fastMs: number,
  ctx?: ConnectorRunContext,
  thoroughMs = 8500,
): number {
  return ctx?.thorough ? Math.max(fastMs, thoroughMs) : fastMs;
}

/**
 * Composes a timeout abort controller with an optional parent AbortSignal so sweep
 * cancellation immediately aborts underlying fetch sockets with zero listener leaks.
 */
export function composeAbortSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let onParentAbort: (() => void) | null = null;

  const cleanup = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (parentSignal && onParentAbort) {
      parentSignal.removeEventListener('abort', onParentAbort);
      onParentAbort = null;
    }
  };

  if (parentSignal?.aborted) {
    controller.abort(parentSignal.reason ?? new DOMException('Aborted', 'AbortError'));
    return { signal: controller.signal, cleanup };
  }

  timer = setTimeout(() => {
    controller.abort(new DOMException(`Timed out after ${timeoutMs}ms`, 'AbortError'));
  }, timeoutMs);

  if (parentSignal) {
    onParentAbort = () => {
      controller.abort(parentSignal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  return { signal: controller.signal, cleanup };
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error) {
    return (
      err.name === 'AbortError' ||
      /aborted|aborterror|timed?\s*out|sweep_budget_exceeded/i.test(err.message)
    );
  }
  return /aborted|aborterror|sweep_budget_exceeded/i.test(String(err));
}

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const RETRYABLE_UPSTREAM_STATUSES = new Set([502, 503, 504]);

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(
      signal.reason ?? new DOMException('Aborted', 'AbortError'),
    );
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 4500,
  parentSignal?: AbortSignal,
): Promise<T> {
  const effectiveParent =
    parentSignal ?? (options.signal as AbortSignal | undefined);
  const { signal, cleanup } = composeAbortSignal(timeoutMs, effectiveParent);
  const isBrowser = typeof window !== 'undefined';
  const isIdempotentGet =
    !options.method || options.method.toUpperCase() === 'GET';
  const maxAttempts = isIdempotentGet && timeoutMs >= 3500 ? 2 : 1;

  try {
    const headers = new Headers(options.headers || {});
    if (!isBrowser && !headers.has('User-Agent')) {
      headers.set('User-Agent', RESEARCH_USER_AGENT);
    }
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const response = await upstreamFetch(url, {
        ...options,
        headers,
        signal,
        cache: 'no-store',
      });

      const rawText = await response.text();
      if (!response.ok) {
        if (
          attempt + 1 < maxAttempts &&
          RETRYABLE_UPSTREAM_STATUSES.has(response.status) &&
          !signal.aborted
        ) {
          await waitAbortable(250, signal);
          continue;
        }
        throw new HttpStatusError(
          response.status,
          `HTTP ${response.status}: ${rawText.slice(0, 180)}`,
        );
      }

      try {
        return JSON.parse(rawText) as T;
      } catch {
        throw new Error(`Invalid JSON response (${rawText.slice(0, 120)})`);
      }
    }

    throw new Error('Unexpected fetch retry exhaustion');
  } finally {
    cleanup();
  }
}

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function stripHtml(input: unknown): string {
  if (typeof input !== 'string') {
    if (Array.isArray(input)) {
      return stripHtml(input.filter((v) => typeof v === 'string').join(' '));
    }
    return '';
  }
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (full, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code >= 0x20 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    })
    .replace(/&#([0-9]+);/g, (full, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return code >= 0x20 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateText(text: string, maxLength = 340): string {
  const clean = text.trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

export function toStringArray(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === 'string') {
    return value
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value
      .flatMap((item) => (typeof item === 'string' ? [item.trim()] : []))
      .filter(Boolean);
  }
  return [];
}

export function cleanDateString(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const trimmed = value.trim();
  const isoMatch = trimmed.match(/^\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const yearMatch = trimmed.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
  if (yearMatch) return yearMatch[1];
  return trimmed.slice(0, 20);
}
