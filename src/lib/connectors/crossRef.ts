import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface CrossRefAuthor {
  given?: string;
  family?: string;
  name?: string;
}

interface CrossRefItem {
  DOI?: string;
  URL?: string;
  title?: string[];
  author?: CrossRefAuthor[];
  'container-title'?: string[];
  publisher?: string;
  type?: string;
  abstract?: string;
  published?: {
    'date-parts'?: number[][];
  };
  'published-print'?: {
    'date-parts'?: number[][];
  };
}

interface CrossRefResponse {
  message?: {
    items?: CrossRefItem[];
  };
}

export async function searchCrossRef(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    query: clean,
    rows: '10',
  });

  const data = await fetchJsonWithTimeout<CrossRefResponse>(
    `https://api.crossref.org/works?${params.toString()}`,
    {},
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const items = data?.message?.items ?? [];
  return items
    .filter((item) => (item.title && item.title[0]) || item.DOI)
    .map((item, idx) => {
      const title = stripHtml(item.title?.[0] || item.DOI || 'CrossRef Work');
      const authors = (item.author ?? [])
        .map((a) =>
          a.name
            ? a.name
            : [a.given, a.family].filter(Boolean).join(' ').trim(),
        )
        .filter(Boolean)
        .slice(0, 4);
      const container = stripHtml(item['container-title']?.[0] || '');
      const year =
        item.published?.['date-parts']?.[0]?.[0] ??
        item['published-print']?.['date-parts']?.[0]?.[0];
      const abstractText = stripHtml(item.abstract);
      const url =
        item.URL ||
        (item.DOI ? `https://doi.org/${encodeURIComponent(item.DOI)}` : '');

      const fallbackSummary = [
        item.type ? `Type: ${item.type}` : null,
        container ? `In: ${container}` : null,
        item.publisher ? `Publisher: ${item.publisher}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      return {
        id: `cr:${item.DOI || idx}`,
        title: truncateText(title, 150),
        url: url || `https://search.crossref.org/?q=${encodeURIComponent(clean)}`,
        sourceId: 'crossref',
        sourceName: 'CrossRef',
        tier: 'scholarship',
        lens,
        date: year ? String(year) : undefined,
        snippet: truncateText(
          abstractText || fallbackSummary || 'Scholarly monograph or journal record indexed in CrossRef.',
          320,
        ),
        authors,
        // Work type ("book-chapter", "dataset") stays out of tags: the bridge
        // finder treats tags as names and would link records by format.
        tags: container ? [truncateText(container, 40)] : [],
        ...(item.type ? { metadata: { workType: item.type } } : {}),
        rawEntities: [
          ...authors,
          ...(item.publisher ? [item.publisher] : []),
          ...(container ? [container] : []),
        ],
      };
    });
}
