import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  RESEARCH_USER_AGENT,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface SecHitSource {
  display_names?: string[];
  form?: string;
  file_date?: string;
  ciks?: string[];
  adsh?: string;
}

interface SecHit {
  _id?: string;
  _source?: SecHitSource;
}

interface SecSearchResponse {
  hits?: {
    hits?: SecHit[];
  };
}

export async function searchSecEdgar(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({ q: clean });
  const data = await fetchJsonWithTimeout<SecSearchResponse>(
    `https://efts.sec.gov/LATEST/search-index?${params.toString()}`,
    {
      headers: {
        'User-Agent': RESEARCH_USER_AGENT,
        'Accept-Encoding': 'gzip, deflate',
      },
    },
    resolveTimeoutMs(4500, ctx, 8500),
    ctx?.signal,
  );

  const hits = (data?.hits?.hits ?? []).slice(0, 10);
  return hits.map((hit, idx) => {
    const src = hit._source ?? {};
    const names = (src.display_names ?? []).filter(Boolean);
    const form = src.form || 'Filing';
    const cik = src.ciks?.[0] || '';
    const rawId = hit._id || `${idx}`;
    const [accession, docName] = rawId.includes(':')
      ? rawId.split(':')
      : [src.adsh || '', ''];

    const numericCik = cik.replace(/^0+/, '') || cik;
    let url = `https://www.sec.gov/edgar/searchedgar/companysearch`;
    if (numericCik && accession && docName) {
      url = `https://www.sec.gov/Archives/edgar/data/${numericCik}/${accession.replace(
        /-/g,
        '',
      )}/${docName}`;
    } else if (cik) {
      url = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(
        cik,
      )}&type=${encodeURIComponent(form)}&owner=include&count=40`;
    }

    const entityTitle = names[0] || `SEC ${form} Record`;

    return {
      id: `sec:${rawId}`,
      title: truncateText(`${entityTitle} — Form ${form}`, 150),
      url,
      sourceId: 'sec_edgar',
      sourceName: 'SEC EDGAR',
      tier: 'primary',
      lens,
      date: cleanDateString(src.file_date),
      snippet: truncateText(
        [
          `SEC Form ${form}`,
          src.file_date ? `Filed ${src.file_date}` : null,
          names.length > 1 ? `Entities: ${names.slice(0, 4).join(', ')}` : null,
          cik ? `CIK ${cik}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        320,
      ),
      authors: names.slice(0, 3),
      tags: [`Form ${form}`, ...(cik ? [`CIK ${cik}`] : [])],
      rawEntities: names.slice(0, 5),
      ...(cik ? { metadata: { cik } } : {}),
    };
  });
}
