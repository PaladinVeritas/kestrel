import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface OrcidExpandedItem {
  'orcid-id'?: string;
  'given-names'?: string | null;
  'family-names'?: string | null;
  'credit-name'?: string | null;
  'other-name'?: string[] | null;
  'institution-name'?: string[] | null;
}

interface OrcidExpandedResponse {
  'expanded-result'?: OrcidExpandedItem[];
}

export async function searchOrcid(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    q: clean,
    rows: '10',
  });

  const data = await fetchJsonWithTimeout<OrcidExpandedResponse>(
    `https://pub.orcid.org/v3.0/expanded-search/?${params.toString()}`,
    {
      headers: {
        Accept: 'application/json',
      },
    },
    resolveTimeoutMs(4000, ctx, 7500),
    ctx?.signal,
  );

  const items = data['expanded-result'] ?? [];
  return items
    .map((item): SearchRecord | null => {
      const orcidId = item['orcid-id']?.trim();
      if (!orcidId) return null;

      const fullName =
        item['credit-name']?.trim() ||
        [item['given-names'], item['family-names']]
          .filter(Boolean)
          .map((s) => String(s).trim())
          .join(' ') ||
        orcidId;

      const institutions = (item['institution-name'] ?? [])
        .map((s) => stripHtml(s))
        .filter(Boolean);
      const otherNames = (item['other-name'] ?? [])
        .map((s) => stripHtml(s))
        .filter(Boolean);

      const snippetParts = [
        `ORCID ${orcidId}`,
        institutions.length
          ? `Affiliations: ${institutions.slice(0, 4).join(', ')}`
          : 'Public researcher registry record',
        otherNames.length
          ? `Other names: ${otherNames.slice(0, 3).join(', ')}`
          : null,
      ].filter(Boolean);

      return {
        id: `orcid:${orcidId}`,
        title: truncateText(`${fullName} — ORCID Researcher`, 150),
        url: `https://orcid.org/${encodeURIComponent(orcidId)}`,
        sourceId: 'orcid',
        sourceName: 'ORCID Researchers',
        tier: 'scholarship',
        lens,
        snippet: truncateText(snippetParts.join(' · '), 320),
        authors: [fullName],
        tags: ['ORCID', ...institutions.slice(0, 3)],
        rawEntities: [fullName, ...institutions.slice(0, 4), ...otherNames.slice(0, 2)],
        metadata: {
          orcid: orcidId,
          osintDateCheck: cleanDateString(undefined) || '',
        },
      };
    })
    .filter((r): r is SearchRecord => r !== null);
}
