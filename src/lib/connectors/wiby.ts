import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface WibyHit {
  URL?: string;
  Title?: string;
  Snippet?: string;
  Description?: string;
}

function cleanWibyText(raw?: string): string {
  if (!raw) return '';
  // Decode HTML entities first so escaped tags like &lt;/TITLE&lt;!-- get stripped cleanly
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<!--[\s\S]*$/g, ' ')
    .replace(/<[^>]*>?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchWiby(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  let items: WibyHit[] = [];
  try {
    const data = await fetchJsonWithTimeout<WibyHit[]>(
      `https://wiby.me/json/?q=${encodeURIComponent(clean)}`,
      {},
      resolveTimeoutMs(4000, ctx, 7500),
      ctx?.signal,
    );
    if (Array.isArray(data)) items = data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    // Wiby returns empty text / non-JSON if no results exist for narrow queries
    if (msg.includes('Invalid JSON')) {
      return [];
    }
    throw err;
  }

  return items
    .filter((item) => item.URL && (item.Title || item.Snippet))
    .slice(0, 12)
    .map((item, idx) => {
      let host = '';
      try {
        host = new URL(item.URL!).hostname.replace(/^www\./, '');
      } catch {
        host = 'indie-web';
      }

      const title = cleanWibyText(item.Title) || host;
      const snippet =
        cleanWibyText(item.Snippet) ||
        cleanWibyText(item.Description) ||
        `Independent webpage archived in Wiby (${host}).`;

      return {
        id: `wb_indie:${idx}:${encodeURIComponent(item.URL!).slice(0, 40)}`,
        title: truncateText(title, 150),
        url: item.URL!,
        sourceId: 'wiby',
        sourceName: 'Wiby Indie Web',
        tier: 'open_web',
        lens,
        snippet: truncateText(snippet, 320),
        authors: host ? [host] : [],
        tags: ['Indie Web', ...(host ? [host] : [])],
        rawEntities: host ? [host] : [],
      };
    });
}
