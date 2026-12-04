import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface WikiHit {
  pageid: number;
  title: string;
  snippet?: string;
  timestamp?: string;
  wordcount?: number;
}

interface WikiResponse {
  query?: {
    search?: WikiHit[];
  };
}

export async function searchWikipedia(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: clean,
    srlimit: '8',
    format: 'json',
    utf8: '1',
    origin: '*',
  });

  const data = await fetchJsonWithTimeout<WikiResponse>(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
    {},
    resolveTimeoutMs(4000, ctx, 7500),
    ctx?.signal,
  );

  const hits = data?.query?.search ?? [];
  return hits.map((hit) => {
    const slug = encodeURIComponent(hit.title.replace(/ /g, '_'));
    const snippet = stripHtml(hit.snippet);
    return {
      id: `wp:${hit.pageid}`,
      title: truncateText(hit.title, 150),
      url: `https://en.wikipedia.org/wiki/${slug}`,
      sourceId: 'wikipedia',
      sourceName: 'Wikipedia',
      tier: 'archive',
      lens,
      date: cleanDateString(hit.timestamp),
      snippet: truncateText(
        snippet || 'Reference baseline article on Wikipedia.',
        320,
      ),
      authors: [],
      tags: ['Reference Baseline'],
      rawEntities: [hit.title],
    };
  });
}
