import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  toStringArray,
  truncateText,
} from './http';

interface CourtListenerResult {
  id?: number;
  caseName?: string;
  absolute_url?: string;
  court?: string;
  court_id?: string;
  dateFiled?: string;
  snippet?: string;
  citation?: string[];
  docketNumber?: string;
}

interface CourtListenerResponse {
  results?: CourtListenerResult[];
}

export async function searchCourtListener(
  query: string,
  lens: SearchLens,
  token?: string,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const cleanToken = token?.trim();
  if (!cleanToken) {
    return {
      records: [],
      skippedReason:
        'Add free CourtListener token in Settings to enable live federal court dockets',
    };
  }

  const clean = query.trim();
  if (!clean) return { records: [] };

  const params = new URLSearchParams({
    q: clean,
    type: 'o',
  });

  const data = await fetchJsonWithTimeout<CourtListenerResponse>(
    `https://www.courtlistener.com/api/rest/v4/search/?${params.toString()}`,
    {
      headers: {
        Authorization: `Token ${cleanToken}`,
      },
    },
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const results = (data?.results ?? []).slice(0, 10);
  const records: SearchRecord[] = results.map((item, idx) => {
    const absUrl = item.absolute_url
      ? item.absolute_url.startsWith('http')
        ? item.absolute_url
        : `https://www.courtlistener.com${item.absolute_url}`
      : 'https://www.courtlistener.com/';

    const citations = toStringArray(item.citation).slice(0, 3);
    const snippet = stripHtml(item.snippet);
    const courtName = item.court || item.court_id;

    return {
      id: `cl:${item.id ?? idx}`,
      title: truncateText(stripHtml(item.caseName || 'Court Opinion'), 150),
      url: absUrl,
      sourceId: 'courtlistener',
      sourceName: 'CourtListener',
      tier: 'primary',
      lens,
      date: cleanDateString(item.dateFiled),
      snippet: truncateText(
        snippet ||
          [
            courtName ? `Court: ${courtName}` : null,
            item.docketNumber ? `Docket: ${item.docketNumber}` : null,
            citations.length ? `Citations: ${citations.join(', ')}` : null,
          ]
            .filter(Boolean)
            .join(' · ') ||
          'Federal/state court opinion indexed on CourtListener.',
        320,
      ),
      authors: courtName ? [courtName] : [],
      tags: [
        ...(courtName ? [courtName] : []),
        ...citations.slice(0, 2),
      ],
      rawEntities: [
        ...(courtName ? [courtName] : []),
        ...(item.caseName ? [item.caseName] : []),
      ],
    };
  });

  return { records };
}
