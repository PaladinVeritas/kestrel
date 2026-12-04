import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface WikisourceHit {
  pageid: number;
  title: string;
  snippet?: string;
  timestamp?: string;
  wordcount?: number;
}

interface WikisourceResponse {
  query?: {
    search?: WikisourceHit[];
  };
}

async function fetchWikisourceHits(
  q: string,
  ctx?: ConnectorRunContext,
): Promise<WikisourceHit[]> {
  const params = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: q,
    srlimit: '7',
    format: 'json',
    utf8: '1',
    origin: '*',
  });

  const data = await fetchJsonWithTimeout<WikisourceResponse>(
    `https://en.wikisource.org/w/api.php?${params.toString()}`,
    {},
    resolveTimeoutMs(4000, ctx, 7500),
    ctx?.signal,
  );

  return data?.query?.search ?? [];
}

export async function searchWikisource(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const hits = await fetchWikisourceHits(clean, ctx);
  return hits.map((hit) => {
    const slug = encodeURIComponent(hit.title.replace(/ /g, '_'));
    const snippet = stripHtml(hit.snippet);
    return {
      id: `ws:${hit.pageid}`,
      title: truncateText(hit.title, 150),
      url: `https://en.wikisource.org/wiki/${slug}`,
      sourceId: 'wikisource',
      sourceName: 'Wikisource',
      tier: 'archive',
      lens,
      date: cleanDateString(hit.timestamp),
      snippet: truncateText(
        snippet || 'Primary historical text / translation archived on Wikisource.',
        320,
      ),
      authors: [],
      tags: [
        'Primary Text',
        ...(hit.wordcount ? [`${hit.wordcount} words`] : []),
      ],
      rawEntities: [],
      metadata: {
        ...(hit.wordcount ? { wordcount: hit.wordcount } : {}),
      },
    };
  });
}
