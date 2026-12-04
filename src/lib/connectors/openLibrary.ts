import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  subject?: string[];
  publisher?: string[];
  ia?: string[];
}

interface OpenLibraryResponse {
  docs?: OpenLibraryDoc[];
}

export async function searchOpenLibrary(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({
    q: clean,
    limit: '12',
    fields: 'key,title,author_name,first_publish_year,subject,publisher,ia',
  });

  const data = await fetchJsonWithTimeout<OpenLibraryResponse>(
    `https://openlibrary.org/search.json?${params.toString()}`,
    {},
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const docs = data?.docs ?? [];
  return docs
    .filter((d) => d.key && d.title)
    .map((doc) => {
      const authors = (doc.author_name ?? []).slice(0, 4);
      const subjects = (doc.subject ?? []).slice(0, 5);
      const publishers = (doc.publisher ?? []).slice(0, 2);
      const hasDigitalScan = Array.isArray(doc.ia) && doc.ia.length > 0;

      const summaryParts: string[] = [];
      if (doc.first_publish_year) {
        summaryParts.push(`First published ${doc.first_publish_year}`);
      }
      if (publishers.length > 0) {
        summaryParts.push(`Publishers: ${publishers.join(', ')}`);
      }
      if (subjects.length > 0) {
        summaryParts.push(`Subjects: ${subjects.join(', ')}`);
      }
      if (hasDigitalScan) {
        summaryParts.push('Digitized edition linked in Internet Archive');
      }

      return {
        id: `ol:${doc.key}`,
        title: truncateText(stripHtml(doc.title || 'Open Library Book'), 150),
        url: `https://openlibrary.org${doc.key}`,
        sourceId: 'open_library',
        sourceName: 'Open Library',
        tier: 'archive',
        lens,
        date: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        snippet: truncateText(
          summaryParts.join(' · ') ||
            'Bibliographic edition archived in Open Library.',
          320,
        ),
        authors,
        tags: [
          ...subjects.slice(0, 3),
          ...(hasDigitalScan ? ['Digitized Scan'] : []),
        ],
        rawEntities: [...authors, ...subjects, ...publishers],
      };
    });
}
