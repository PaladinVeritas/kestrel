import {
  SearchLens,
  SearchRecord,
  WaybackSnapshot,
  WaybackUrlLookupResult,
} from '@/types/search';
import { foldDiacritics } from '@/lib/osintDetect';
import {
  cleanDateString,
  composeAbortSignal,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  upstreamFetch,
  stripHtml,
  truncateText,
} from './http';

interface GdeltArticle {
  url?: string;
  title?: string;
  seendate?: string;
  domain?: string;
  sourcecountry?: string;
  language?: string;
}

interface GdeltResponse {
  articles?: GdeltArticle[];
}

function parseGdeltDate(seen?: string): string | undefined {
  if (!seen) return undefined;
  const m = seen.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return cleanDateString(seen);
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export async function searchGdelt(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
  rawPrompt?: string,
): Promise<SearchRecord[]> {
  // Pass-through apart from GDELT's own syntax limits: only plain ASCII words,
  // quotes and hyphens are kept (existing behaviour, unverified against the API).
  const clean = foldDiacritics(query)
    .replace(/[^\w\s"-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 3) return [];

  const params = new URLSearchParams({
    query: clean,
    mode: 'artlist',
    maxrecords: '12',
    format: 'json',
  });

  // GDELT measured ~12 s per answer and allows one request per 5 s; when it
  // throttles it replies 200 with a plain-text notice instead of JSON.
  const { signal, cleanup } = composeAbortSignal(
    resolveTimeoutMs(12000, ctx, 20000),
    ctx?.signal,
  );
  let data: GdeltResponse;
  try {
    const response = await upstreamFetch(
      `https://api.gdeltproject.org/api/v2/doc/doc?${params.toString()}`,
      { signal, cache: 'no-store' },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.text()).trim();
    if (!body.startsWith('{')) {
      throw new Error('GDELT rate-limited (1 request / 5 s)');
    }
    data = JSON.parse(body) as GdeltResponse;
  } finally {
    cleanup();
  }

  const articles = data?.articles ?? [];
  return articles
    .filter((a) => a.url && a.title)
    .map((article, idx) => ({
      id: `gdelt:${idx}:${encodeURIComponent(article.url || '').slice(0, 40)}`,
      title: truncateText(stripHtml(article.title || 'GDELT Dispatch'), 150),
      url: article.url!,
      sourceId: 'gdelt',
      sourceName: 'GDELT Global Press',
      tier: 'open_web',
      lens,
      date: parseGdeltDate(article.seendate),
      snippet: truncateText(
        [
          article.domain ? `Domain: ${article.domain}` : null,
          article.sourcecountry ? `Region: ${article.sourcecountry}` : null,
          article.language ? `Language: ${article.language}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Global reporting record indexed by GDELT.',
        320,
      ),
      authors: article.domain ? [article.domain] : [],
      tags: [
        ...(article.sourcecountry ? [article.sourcecountry] : []),
        ...(article.language ? [article.language] : []),
      ],
      rawEntities: [
        ...(article.domain ? [article.domain] : []),
        ...(article.sourcecountry ? [article.sourcecountry] : []),
      ],
    }));
}

export function extractDomainFromQuery(query: string): string | null {
  const urlMatch = query.match(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?)/i);
  if (urlMatch) return urlMatch[1];
  const domainMatch = query.match(/\b([a-z0-9-]+\.[a-z]{2,}(?:\/[^\s]*)?)\b/i);
  if (domainMatch) {
    const candidate = domainMatch[1].toLowerCase();
    if (!candidate.endsWith('.pdf') && !candidate.endsWith('.txt')) {
      return candidate;
    }
  }
  return null;
}

export async function searchWaybackCdx(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const domain = extractDomainFromQuery(query);
  if (!domain && lens !== 'deep') {
    return {
      records: [],
      skippedReason:
        'On-demand: switch to Deleted & Deep lens or click Check Wayback on any card',
    };
  }

  let targetPattern = '';
  if (domain) {
    targetPattern = domain.includes('/') ? `${domain}*` : `${domain}/*`;
  } else {
    const terms = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .sort((a, b) => b.length - a.length);
    if (terms.length === 0) {
      return {
        records: [],
        skippedReason: 'Query too short for Wayback URL pattern probe',
      };
    }
    targetPattern = `*.org/*${terms[0]}*`;
  }

  const params = new URLSearchParams({
    url: targetPattern,
    output: 'json',
    limit: '6',
    collapse: 'urlkey',
    filter: 'statuscode:200',
  });

  const rows = await fetchJsonWithTimeout<string[][]>(
    `https://web.archive.org/cdx/search/cdx?${params.toString()}`,
    {},
    resolveTimeoutMs(4200, ctx, 7500),
    ctx?.signal,
  );

  if (!Array.isArray(rows) || rows.length <= 1) {
    return { records: [] };
  }

  const header = rows[0];
  const tsIdx = header.indexOf('timestamp');
  const origIdx = header.indexOf('original');
  const mimeIdx = header.indexOf('mimetype');

  const records: SearchRecord[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const timestamp = row[tsIdx] || '';
    const original = row[origIdx] || '';
    const mime = row[mimeIdx] || 'text/html';
    if (!timestamp || !original) continue;

    const dateFormatted =
      timestamp.length >= 8
        ? `${timestamp.slice(0, 4)}-${timestamp.slice(4, 6)}-${timestamp.slice(6, 8)}`
        : undefined;

    let hostname = '';
    try {
      hostname = new URL(original).hostname;
    } catch {
      hostname = original.slice(0, 40);
    }

    records.push({
      id: `wb:${timestamp}:${i}`,
      title: truncateText(`Archived: ${original}`, 150),
      url: `https://web.archive.org/web/${timestamp}/${original}`,
      sourceId: 'wayback',
      sourceName: 'Wayback CDX',
      tier: 'open_web',
      lens,
      date: dateFormatted,
      snippet: truncateText(
        `Historical Wayback snapshot captured on ${dateFormatted || timestamp} (${mime}) from ${hostname}.`,
        320,
      ),
      authors: hostname ? [hostname] : [],
      tags: ['Snapshot', mime],
      rawEntities: hostname ? [hostname] : [],
    });
  }

  return { records };
}

/**
 * On-demand single-URL Wayback CDX snapshot lookup for individual card inspection.
 */
export async function lookupWaybackUrlSnapshots(
  targetUrl: string,
  ctx?: ConnectorRunContext,
): Promise<WaybackUrlLookupResult> {
  const calendarUrl = `https://web.archive.org/web/*/${targetUrl}`;
  const params = new URLSearchParams({
    url: targetUrl,
    output: 'json',
    limit: '-6',
    collapse: 'timestamp:6',
    filter: 'statuscode:200',
  });

  const rows = await fetchJsonWithTimeout<string[][]>(
    `https://web.archive.org/cdx/search/cdx?${params.toString()}`,
    {},
    resolveTimeoutMs(4800, ctx, 7500),
    ctx?.signal,
  );

  if (!Array.isArray(rows) || rows.length <= 1) {
    return { targetUrl, snapshots: [], calendarUrl };
  }

  const header = rows[0];
  const tsIdx = header.indexOf('timestamp');
  const origIdx = header.indexOf('original');
  const mimeIdx = header.indexOf('mimetype');
  const statusIdx = header.indexOf('statuscode');

  const snapshots: WaybackSnapshot[] = [];
  for (let i = rows.length - 1; i >= 1; i -= 1) {
    const row = rows[i];
    const timestamp = row[tsIdx] || '';
    const original = row[origIdx] || targetUrl;
    const mimeType = row[mimeIdx] || 'text/html';
    const statusCode = row[statusIdx] || '200';
    if (!timestamp) continue;

    const date =
      timestamp.length >= 8
        ? `${timestamp.slice(0, 4)}-${timestamp.slice(4, 6)}-${timestamp.slice(6, 8)}`
        : undefined;

    snapshots.push({
      timestamp,
      date,
      archiveUrl: `https://web.archive.org/web/${timestamp}/${original}`,
      mimeType,
      statusCode,
    });
    if (snapshots.length >= 6) break;
  }

  return { targetUrl, snapshots, calendarUrl };
}
