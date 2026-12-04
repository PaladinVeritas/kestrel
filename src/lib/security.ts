/**
 * Client- & server-safe security helpers for external URLs, SSRF defense,
 * and strict API payload bounds.
 */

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

function parseIpv4Octets(hostname: string): number[] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isDisallowedIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  // 0.0.0.0/8 (this network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local / cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 or 192.168.0.0/16
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  if (a >= 224) return true;
  return false;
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

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isDisallowedIpv4(ipv4);
  }

  // IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:)
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('::ffff:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb')
    ) {
      return true;
    }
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
