import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface FedRegAgency {
  name?: string;
}

interface FedRegDoc {
  document_number?: string;
  title?: string;
  html_url?: string;
  abstract?: string;
  publication_date?: string;
  type?: string;
  agencies?: FedRegAgency[];
}

interface FedRegResponse {
  results?: FedRegDoc[];
}

export async function searchFederalRegister(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    'conditions[term]': clean,
    per_page: '10',
  });

  const data = await fetchJsonWithTimeout<FedRegResponse>(
    `https://www.federalregister.gov/api/v1/documents.json?${params.toString()}`,
    {},
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const docs = data?.results ?? [];
  return docs
    .filter((d) => d.title && d.html_url)
    .map((doc, idx) => {
      const agencyNames = (doc.agencies ?? [])
        .map((a) => a.name)
        .filter((v): v is string => Boolean(v))
        .slice(0, 4);
      const abstractText = stripHtml(doc.abstract);

      return {
        id: `fr:${doc.document_number || idx}`,
        title: truncateText(stripHtml(doc.title || 'Federal Register Notice'), 150),
        url: doc.html_url!,
        sourceId: 'federal_register',
        sourceName: 'Federal Register',
        tier: 'primary',
        lens,
        date: cleanDateString(doc.publication_date),
        snippet: truncateText(
          abstractText ||
            [
              doc.type ? `Type: ${doc.type}` : null,
              agencyNames.length
                ? `Agencies: ${agencyNames.join(', ')}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ') ||
            'Official US Federal Register filing.',
          320,
        ),
        authors: agencyNames,
        tags: [
          ...(doc.type ? [doc.type] : []),
          ...(doc.document_number ? [`Doc ${doc.document_number}`] : []),
        ],
        rawEntities: agencyNames,
      };
    });
}
