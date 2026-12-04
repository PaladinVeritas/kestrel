import { RESEARCH_USER_AGENT } from '@/lib/connectors/http';
import { BROWSER_DIRECT_ORIGINS, RELAY_ORIGIN } from '@/lib/connectors/browserOrigins';

export interface RelayInfo {
  version: number;
  socks: boolean;
}

/**
 * Only called when the user switched the relay on: probing 127.0.0.1 can
 * trigger the browser's local-network permission prompt.
 */
export async function probeRelay(timeoutMs = 1500): Promise<RelayInfo | null> {
  try {
    const res = await fetch(`${RELAY_ORIGIN}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RelayInfo>;
    return typeof data.version === 'number'
      ? { version: data.version, socks: Boolean(data.socks) }
      : null;
  } catch {
    return null;
  }
}

function postRelay(path: string, payload: unknown, signal?: AbortSignal | null): Promise<Response> {
  return fetch(`${RELAY_ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: signal ?? undefined,
    cache: 'no-store',
  });
}

/** The relay's own JSON answers, and its errors (which carry no upstream status). */
async function relayJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) {
    throw new Error(data?.error ? `Relay: ${data.error}` : `Relay HTTP ${res.status}`);
  }
  return data;
}

const NULL_BODY_STATUSES = new Set([204, 205, 304]);

/** fetch() look-alike that runs the request from the local relay. */
export async function relayFetch(
  url: string,
  init: RequestInit = {},
  viaSocks = false,
): Promise<Response> {
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((value, key) => {
    headers[key] = value;
  });
  if (!headers['user-agent']) headers['user-agent'] = RESEARCH_USER_AGENT;
  if (init.body != null && typeof init.body !== 'string') {
    throw new Error('Relay supports string request bodies only');
  }
  const res = await postRelay(
    '/fetch',
    { url, method: init.method ?? 'GET', headers, body: init.body ?? undefined, viaSocks },
    init.signal,
  );
  const status = Number(res.headers.get('x-relay-status'));
  if (!status) return relayJson<never>(res);
  const contentType = res.headers.get('content-type');
  // Response() accepts only 200-599; anything else upstream is reported as a bad gateway.
  return new Response(NULL_BODY_STATUSES.has(status) ? null : res.body, {
    status: status >= 200 && status <= 599 ? status : 502,
    headers: contentType ? { 'content-type': contentType } : {},
  });
}

const DIRECT_ORIGINS = new Set<string>(BROWSER_DIRECT_ORIGINS);

/**
 * Upstream transport while the relay is connected: CORS-open hosts stay direct
 * (browsers allow only ~6 connections to one address, so queueing them behind
 * the relay just slows the sweep); everything else goes through the relay.
 */
export function relayTransport(url: string, init?: RequestInit): Promise<Response> {
  let origin = '';
  try {
    origin = new URL(url).origin;
  } catch {
    // Relative or invalid URL: let fetch handle (and reject) it.
  }
  return DIRECT_ORIGINS.has(origin) ? fetch(url, init) : relayFetch(url, init);
}

export function relayWhois(
  domain: string,
  signal?: AbortSignal,
): Promise<{ servers: string[]; text: string }> {
  return postRelay('/whois', { domain }, signal).then((res) => relayJson(res));
}
