import { SearchLens, SearchRecord } from '@/types/search';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  HttpStatusError,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface ProPublicaOrg {
  ein: number;
  strein?: string;
  name: string;
  sub_name?: string;
  city?: string;
  state?: string;
  ntee_code?: string;
  subseccd?: number;
}

interface ProPublicaResponse {
  organizations?: ProPublicaOrg[];
}

export async function searchProPublica(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({ q: clean });
  let data: ProPublicaResponse;
  try {
    data = await fetchJsonWithTimeout<ProPublicaResponse>(
      `https://projects.propublica.org/nonprofits/api/v2/search.json?${params.toString()}`,
      {},
      resolveTimeoutMs(4500, ctx, 8500),
      ctx?.signal,
    );
  } catch (err) {
    // ProPublica API v2 returns HTTP 404 with total_results: 0 when no orgs match
    if (err instanceof HttpStatusError && err.status === 404) {
      return [];
    }
    throw err;
  }

  const orgs = (data?.organizations ?? []).slice(0, 10);
  return orgs.map((org) => {
    const location = [org.city, org.state].filter(Boolean).join(', ');
    const codeLabel = org.subseccd ? `501(c)(${org.subseccd})` : 'Tax-Exempt Org';
    const einLabel = org.strein || String(org.ein);
    const dba =
      org.sub_name && org.sub_name.toLowerCase() !== org.name.toLowerCase()
        ? ` (DBA: ${org.sub_name})`
        : '';

    return {
      id: `pp:${org.ein}`,
      title: truncateText(`${org.name}${dba}`, 150),
      url: `https://projects.propublica.org/nonprofits/organizations/${org.ein}`,
      sourceId: 'propublica',
      sourceName: 'ProPublica 990s',
      tier: 'primary',
      lens,
      snippet: truncateText(
        [
          `${codeLabel} · EIN ${einLabel}`,
          location ? `Location: ${location}` : null,
          org.ntee_code ? `NTEE: ${org.ntee_code}` : null,
          'View IRS Form 990 filings, grants, and executive disclosures.',
        ]
          .filter(Boolean)
          .join(' · '),
        320,
      ),
      authors: [],
      tags: [
        codeLabel,
        ...(org.ntee_code ? [`NTEE ${org.ntee_code}`] : []),
        ...(location ? [location] : []),
      ],
      rawEntities: [
        org.name,
        ...(org.sub_name ? [org.sub_name] : []),
        ...(location ? [location] : []),
      ],
      metadata: {
        ein: einLabel,
      },
    };
  });
}
