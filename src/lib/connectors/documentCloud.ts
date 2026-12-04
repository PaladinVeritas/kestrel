import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface DocumentCloudOrg {
  id?: number;
  name?: string;
}

interface DocumentCloudDoc {
  id: number | string;
  title?: string;
  description?: string;
  source?: string;
  pages?: number;
  page_count?: number;
  created_at?: string;
  canonical_url?: string;
  published_url?: string;
  pdf_url?: string;
  organization?: number | DocumentCloudOrg;
}

interface DocumentCloudResponse {
  results?: DocumentCloudDoc[];
}

export async function searchDocumentCloud(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    q: clean,
    per_page: '12',
    expand: 'organization',
  });

  const data = await fetchJsonWithTimeout<DocumentCloudResponse>(
    `https://api.www.documentcloud.org/api/documents/search/?${params.toString()}`,
    {},
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const results = data?.results ?? [];
  return results.map((doc) => {
    const orgName =
      typeof doc.organization === 'object' && doc.organization?.name
        ? doc.organization.name
        : undefined;
    const pages = doc.pages ?? doc.page_count;
    const url =
      doc.canonical_url ||
      doc.published_url ||
      `https://www.documentcloud.org/documents/${doc.id}`;
    const desc = stripHtml(doc.description);
    const sourceText = stripHtml(doc.source);

    const snippetParts: string[] = [];
    if (desc) snippetParts.push(desc);
    if (sourceText) snippetParts.push(`Source: ${sourceText}`);
    if (orgName) snippetParts.push(`Published by: ${orgName}`);
    if (pages) snippetParts.push(`${pages} pages`);

    return {
      id: `dc:${doc.id}`,
      title: truncateText(stripHtml(doc.title || `DocumentCloud #${doc.id}`), 150),
      url,
      sourceId: 'documentcloud',
      sourceName: 'DocumentCloud',
      tier: 'primary',
      lens,
      date: cleanDateString(doc.created_at),
      snippet: truncateText(
        snippetParts.join(' · ') || 'Primary investigative document on DocumentCloud.',
        320,
      ),
      authors: orgName ? [orgName] : [],
      tags: [
        ...(pages ? [`${pages}p`] : []),
        ...(doc.pdf_url ? ['PDF'] : []),
      ],
      rawEntities: [
        ...(orgName ? [orgName] : []),
        ...(sourceText ? [sourceText] : []),
      ],
      metadata: {
        ...(pages ? { pages } : {}),
        ...(doc.pdf_url ? { pdf_url: doc.pdf_url } : {}),
      },
    };
  });
}
