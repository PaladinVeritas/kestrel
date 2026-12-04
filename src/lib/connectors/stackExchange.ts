import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface StackExchangeItem {
  question_id?: number;
  title?: string;
  link?: string;
  tags?: string[];
  score?: number;
  answer_count?: number;
  is_answered?: boolean;
  creation_date?: number;
  owner?: {
    display_name?: string;
  };
}

interface StackExchangeResponse {
  items?: StackExchangeItem[];
}

function selectSitesForLens(lens: SearchLens): string[] {
  switch (lens) {
    case 'osint':
      return ['security', 'law'];
    case 'deep':
      return ['history', 'skeptics'];
    case 'primary':
      return ['law', 'history'];
    case 'all':
    default:
      return ['security', 'history'];
  }
}

export async function searchStackExchange(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const timeoutMs = resolveTimeoutMs(4200, ctx, 7500);
  const sites = selectSitesForLens(lens);
  const settled = await Promise.allSettled(
    sites.map(async (site) => {
      const params = new URLSearchParams({
        order: 'desc',
        sort: 'relevance',
        q: clean,
        site,
        pagesize: '7',
      });
      const resp = await fetchJsonWithTimeout<StackExchangeResponse>(
        `https://api.stackexchange.com/2.3/search/advanced?${params.toString()}`,
        {},
        timeoutMs,
        ctx?.signal,
      );
      return { site, items: resp.items ?? [] };
    }),
  );

  const records: SearchRecord[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { site, items } = res.value;
    for (const item of items) {
      if (!item.question_id || !item.link || !item.title) continue;

      const dateStr =
        typeof item.creation_date === 'number' && item.creation_date > 0
          ? new Date(item.creation_date * 1000).toISOString().slice(0, 10)
          : undefined;

      const cleanTitle = stripHtml(item.title);
      const itemTags = (item.tags ?? []).slice(0, 4);
      const author = stripHtml(item.owner?.display_name ?? '');

      records.push({
        id: `se:${site}:${item.question_id}`,
        title: truncateText(cleanTitle, 160),
        url: item.link,
        sourceId: 'stackexchange',
        sourceName: 'Stack Exchange',
        tier: 'community',
        lens,
        date: dateStr,
        snippet: truncateText(
          `${site}.stackexchange.com · ${item.score ?? 0} score · ${
            item.answer_count ?? 0
          } answers${item.is_answered ? ' (answered)' : ''}${
            itemTags.length ? ` · Tags: ${itemTags.join(', ')}` : ''
          }`,
          300,
        ),
        authors: author ? [author] : [],
        tags: [site, ...itemTags],
        rawEntities: [...itemTags],
        metadata: {
          site,
          score: item.score ?? 0,
          answers: item.answer_count ?? 0,
        },
      });
    }
  }

  return records.slice(0, 12);
}
