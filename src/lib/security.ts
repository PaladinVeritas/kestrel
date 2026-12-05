/**
 * Client- & server-safe security helpers for external URLs, SSRF defense,
 * and strict API payload bounds.
 */

import ipaddr from 'ipaddr.js';

export function clampText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen).trim();
}

/**
 * Ensures an arbitrary URL from an external feed or connector can only ever
 * resolve to http: or https:, blocking javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeExternalUrl(raw?: string | null): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Allowlist, not blocklist: only plain public unicast passes. IPv6 must also sit
 * in global unicast 2000::/3, because ipaddr.js calls the deprecated
 * IPv4-compatible form (::7f00:1 = 127.0.0.1) "unicast".
 */
function isDisallowedIp(host: string): boolean {
  const addr = ipaddr.process(host);
  if (addr.range() !== 'unicast') return true;
  return addr.kind() === 'ipv6' && (addr.toByteArray()[0] & 0xe0) !== 0x20;
}

export function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'host.docker.internal' ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  // Integer / octal / hex IPv4 aliases like http://2130706433 or http://0x7f000001
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }

  if (ipaddr.isValid(host)) {
    return isDisallowedIp(host);
  }

  return false;
}

/**
 * Validates outbound user-configurable service URLs (such as custom SearXNG)
 * against SSRF vectors (loopback, RFC1918 private nets, cloud metadata IPs).
 */
export function validateSafeOutboundUrl(
  raw: string,
  options?: { allowLocalDev?: boolean },
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL is empty' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Malformed URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded credentials in URL are not allowed' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    options?.allowLocalDev &&
    (host === 'localhost' || host === '127.0.0.1' || host === '::1')
  ) {
    return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
  }

  if (isDisallowedHostname(parsed.hostname)) {
    return {
      ok: false,
      reason: 'Private, loopback, link-local, or internal hosts are blocked',
    };
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}
