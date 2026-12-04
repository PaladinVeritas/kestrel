import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface OpenAlexAuthorship {
  author?: {
    display_name?: string;
  };
}

interface OpenAlexTopic {
  display_name?: string;
}

interface OpenAlexWork {
  id: string;
  title?: string;
  publication_year?: number;
  doi?: string;
  cited_by_count?: number;
  primary_location?: {
    landing_page_url?: string;
    source?: {
      display_name?: string;
    };
  };
  authorships?: OpenAlexAuthorship[];
  topics?: OpenAlexTopic[];
  abstract_inverted_index?: Record<string, number[]> | null;
}

interface OpenAlexResponse {
  results?: OpenAlexWork[];
}

function reconstructAbstract(
  invertedIndex?: Record<string, number[]> | null,
): string {
  if (!invertedIndex) return '';
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      pairs.push([pos, word]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map(([, w]) => w).join(' ');
}

export async function searchOpenAlex(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    search: clean,
    'per-page': '12',
    select:
      'id,title,publication_year,doi,primary_location,authorships,topics,abstract_inverted_index,cited_by_count',
  });

  const data = await fetchJsonWithTimeout<OpenAlexResponse>(
    `https://api.openalex.org/works?${params.toString()}`,
    {},
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const results = data?.results ?? [];
  return results.map((work) => {
    const authors = (work.authorships ?? [])
      .map((a) => a.author?.display_name)
      .filter((v): v is string => Boolean(v))
      .slice(0, 4);
    const topics = (work.topics ?? [])
      .map((t) => t.display_name)
      .filter((v): v is string => Boolean(v))
      .slice(0, 4);

    const abstractText = stripHtml(
      reconstructAbstract(work.abstract_inverted_index),
    );
    const venue = work.primary_location?.source?.display_name;
    const url =
      work.doi ||
      work.primary_location?.landing_page_url ||
      work.id;

    return {
      id: `oa:${work.id.split('/').pop() || work.id}`,
      title: truncateText(stripHtml(work.title || 'Untitled Academic Work'), 150),
      url,
      sourceId: 'openalex',
      sourceName: 'OpenAlex',
      tier: 'scholarship',
      lens,
      date: work.publication_year ? String(work.publication_year) : undefined,
      snippet: truncateText(
        abstractText ||
          [
            venue ? `Published in ${venue}` : null,
            topics.length ? `Topics: ${topics.join(', ')}` : null,
          ]
            .filter(Boolean)
            .join(' · ') ||
          'Academic paper indexed in OpenAlex.',
        320,
      ),
      authors,
      tags: [
        ...topics.slice(0, 3),
        ...(typeof work.cited_by_count === 'number'
          ? [`${work.cited_by_count} citations`]
          : []),
      ],
      rawEntities: [...authors, ...topics],
      metadata: {
        ...(typeof work.cited_by_count === 'number'
          ? { cited_by: work.cited_by_count }
          : {}),
        ...(venue ? { venue } : {}),
      },
    };
  });
}
