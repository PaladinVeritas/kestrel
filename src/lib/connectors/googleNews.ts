import { SearchLens, SearchRecord } from '@/types/search';
import {
  buildNameOrClause,
  detectOsintTarget,
  isTwoWordEntityQuery,
} from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import {
  cleanDateString,
  composeAbortSignal,
  upstreamFetch,
  ConnectorRunContext,
  RESEARCH_USER_AGENT,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

function decodeXmlTagContent(raw: string): string {
  const noCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  let decoded = stripHtml(noCdata);
  if (/<\/?(?:a|font|ol|li|p|br|div|span|b|i|strong|em)\b/i.test(decoded)) {
    decoded = stripHtml(decoded);
  }
  return decoded;
}

function extractXmlTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlTagContent(m[1]) : '';
}

function extractSourceUrl(block: string): string {
  const m = block.match(/<source\s+url="([^"]+)"/i);
  return m ? m[1].trim() : '';
}

export async function searchGoogleNews(
  query: string,
  lens: SearchLens,
  rawPrompt?: string,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const target = detectOsintTarget(rawPrompt || query, { lens });
  const ops = parseQueryOperators(rawPrompt || query);
  const unquotedClean =
    ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() || query.trim();
  const isTwoWord = !target && isTwoWordEntityQuery(rawPrompt || query);

  let searchQ = query.trim();
  if (target?.kind === 'person') {
    const nameClause = buildNameOrClause(target.value);
    // Keep top 1-2 context terms so regional press isn't over-constrained
    const ctx = (target.contextTerms ?? []).slice(0, 2).join(' ');
    searchQ = `${nameClause}${ctx ? ` ${ctx}` : ''}`;
  } else if (isTwoWord) {
    searchQ = buildNameOrClause(unquotedClean);
  } else if (target?.kind === 'domain') {
    searchQ = `"${target.value}" OR "${target.rootLabel}"`;
  } else if (target?.kind === 'handle') {
    searchQ = `"${target.value}"`;
  }

  if (!searchQ || searchQ.length < 2) {
    return { records: [] };
  }

  const { signal, cleanup } = composeAbortSignal(
    resolveTimeoutMs(4200, ctx, 7000),
    ctx?.signal,
  );

  try {
    const params = new URLSearchParams({ q: searchQ });
    const response = await upstreamFetch(
      `https://news.google.com/rss/search?${params.toString()}`,
      {
        headers: {
          'User-Agent': RESEARCH_USER_AGENT,
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
        },
        signal,
        cache: 'no-store',
      },
    );

    if (response.status === 429) {
      return {
        records: [],
        skippedReason: 'Google News RSS rate-limited (429)',
      };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const xml = await response.text();
    const items = Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)).slice(
      0,
      15,
    );

    const isExactTarget =
      target?.kind === 'person' || target?.kind === 'handle' || isTwoWord;

    const records: SearchRecord[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const block = items[i][1];
      const title = extractXmlTag(block, 'title');
      const link = extractXmlTag(block, 'link');
      if (!title || !link || !/^https?:\/\//i.test(link)) continue;

      const pubDateRaw = extractXmlTag(block, 'pubDate');
      const publisher = extractXmlTag(block, 'source');
      const publisherUrl = extractSourceUrl(block);
      let description = extractXmlTag(block, 'description');
      if (description && title && description.toLowerCase().startsWith(title.toLowerCase())) {
        description = description
          .slice(title.length)
          .replace(/^[\s—–-]+/, '')
          .trim();
      }
      if (publisher && description.toLowerCase() === publisher.toLowerCase()) {
        description = '';
      }

      let parsedIsoDate: string | undefined;
      if (pubDateRaw) {
        const parsed = Date.parse(pubDateRaw);
        if (!Number.isNaN(parsed)) {
          parsedIsoDate = new Date(parsed).toISOString().slice(0, 10);
        } else {
          parsedIsoDate = cleanDateString(pubDateRaw);
        }
      }

      let pubHost = '';
      if (publisherUrl) {
        try {
          pubHost = new URL(publisherUrl).hostname.replace(/^www\./, '');
        } catch {
          pubHost = '';
        }
      }

      records.push({
        id: `gnews:${i}:${encodeURIComponent(link).slice(-32)}`,
        title: truncateText(title, 160),
        url: link,
        sourceId: 'google_news',
        sourceName: 'Google News Press',
        tier: 'open_web',
        lens,
        date: parsedIsoDate,
        snippet: truncateText(
          [
            publisher ? `Publisher: ${publisher}` : null,
            pubHost ? `(${pubHost})` : null,
            description && description !== title ? `— ${description}` : null,
          ]
            .filter(Boolean)
            .join(' ') || 'Public press mention indexed via Google News RSS.',
          330,
        ),
        authors: publisher ? [publisher] : pubHost ? [pubHost] : [],
        tags: [
          'Press',
          'Google News',
          ...(publisher ? [publisher] : []),
          ...(pubHost ? [pubHost] : []),
        ],
        rawEntities: [
          ...(publisher ? [publisher] : []),
          ...(pubHost ? [pubHost] : []),
        ],
        ...(isExactTarget ? { metadata: { exactIndexMatch: 'press' } } : {}),
      });
    }

    return { records };
  } finally {
    cleanup();
  }
}
