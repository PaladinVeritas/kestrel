import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface GleifOtherName {
  name?: string;
  type?: string;
}

interface GleifAddress {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}

interface GleifRecordItem {
  id?: string;
  attributes?: {
    lei?: string;
    entity?: {
      legalName?: {
        name?: string;
      };
      otherNames?: GleifOtherName[] | null;
      jurisdiction?: string | null;
      status?: string | null;
      category?: string | null;
      creationDate?: string | null;
      legalAddress?: GleifAddress | null;
      headquartersAddress?: GleifAddress | null;
    };
    registration?: {
      initialRegistrationDate?: string | null;
      status?: string | null;
    };
  };
}

interface GleifResponse {
  data?: GleifRecordItem[];
}

export async function searchGleif(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    'filter[fulltext]': clean,
    'page[size]': '10',
  });

  const res = await fetchJsonWithTimeout<GleifResponse>(
    `https://api.gleif.org/api/v1/lei-records?${params.toString()}`,
    {},
    resolveTimeoutMs(4200, ctx, 8000),
    ctx?.signal,
  );

  const items = res.data ?? [];
  return items
    .map((item): SearchRecord | null => {
      const attr = item.attributes;
      const lei = attr?.lei?.trim() || item.id?.trim();
      const legalName = attr?.entity?.legalName?.name?.trim();
      if (!lei || !legalName) return null;

      const status = attr?.entity?.status?.trim() || 'UNKNOWN';
      const jurisdiction = attr?.entity?.jurisdiction?.trim() || '';
      const hq = attr?.entity?.headquartersAddress || attr?.entity?.legalAddress;
      const location = [hq?.city, hq?.country].filter(Boolean).join(', ');
      const otherNames = (attr?.entity?.otherNames ?? [])
        .map((n) => n.name?.trim())
        .filter((v): v is string => Boolean(v));

      const dateStr =
        cleanDateString(attr?.entity?.creationDate ?? undefined) ||
        cleanDateString(attr?.registration?.initialRegistrationDate ?? undefined);

      const snippetParts = [
        `LEI ${lei}`,
        `Status: ${status}`,
        jurisdiction ? `Jurisdiction: ${jurisdiction}` : null,
        location ? `HQ: ${location}` : null,
        otherNames.length
          ? `Other names: ${otherNames.slice(0, 3).join(', ')}`
          : null,
      ].filter(Boolean);

      return {
        id: `gleif:${lei}`,
        title: truncateText(`${legalName} (LEI)`, 155),
        url: `https://search.gleif.org/#/record/${encodeURIComponent(lei)}`,
        sourceId: 'gleif',
        sourceName: 'GLEIF Corporate LEI',
        tier: 'primary',
        lens,
        date: dateStr,
        snippet: truncateText(snippetParts.join(' · '), 330),
        authors: [],
        tags: [
          'LEI Registry',
          status,
          ...(jurisdiction ? [jurisdiction] : []),
          ...(location ? [location] : []),
        ],
        rawEntities: [
          legalName,
          ...otherNames.slice(0, 3),
          ...(location ? [location] : []),
        ],
        metadata: {
          lei,
          status,
          ...(jurisdiction ? { jurisdiction } : {}),
        },
      };
    })
    .filter((r): r is SearchRecord => r !== null);
}
