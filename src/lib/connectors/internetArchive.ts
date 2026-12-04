import { SearchLens, SearchRecord } from '@/types/search';
import { parsePromptConstraints } from '@/lib/relevance';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  toStringArray,
  truncateText,
} from './http';

interface ArchiveDoc {
  identifier?: string;
  title?: string | string[];
  description?: string | string[];
  creator?: string | string[];
  date?: string;
  subject?: string | string[];
  collection?: string | string[];
  mediatype?: string;
  downloads?: number;
}

interface ArchiveResponse {
  response?: {
    docs?: ArchiveDoc[];
  };
}

function buildArchiveUrl(q: string, rows = 14): string {
  const params = new URLSearchParams({
    q,
    output: 'json',
    rows: String(rows),
    page: '1',
  });
  const fields = [
    'identifier',
    'title',
    'description',
    'creator',
    'date',
    'subject',
    'collection',
    'mediatype',
    'downloads',
  ];
  for (const f of fields) {
    params.append('fl[]', f);
  }
  return `https://archive.org/advancedsearch.php?${params.toString()}`;
}

export async function searchInternetArchive(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.replace(/[()]/g, ' ').trim();
  if (!clean) return [];

  // Build strict Lucene clauses so anchored numbers/versions (e.g. "gta 6" / "gta vi")
  // and distinct topical terms must co-occur rather than fuzzy-matching one word.
  const constraints = parsePromptConstraints(clean);
  const clauses: string[] = [];
  for (const anchor of constraints.anchored) {
    const quotedAliases = anchor.aliases.slice(0, 4).map((a) => `"${a}"`);
    clauses.push(`(${quotedAliases.join(' OR ')})`);
  }
  for (const term of constraints.topicalTerms) {
    clauses.push(term);
  }
  const preciseExpr = clauses.length > 0 ? clauses.join(' AND ') : clean;

  // Single broad round-trip (eliminates slow sequential retry); lens & relevance scoring handle ranking.
  const data = await fetchJsonWithTimeout<ArchiveResponse>(
    buildArchiveUrl(`(${preciseExpr})`, 14),
    {},
    resolveTimeoutMs(4200, ctx, 8500),
    ctx?.signal,
  );
  const docs = data?.response?.docs ?? [];

  const records: SearchRecord[] = [];
  for (const doc of docs) {
    if (!doc.identifier) continue;
    const rawTitle = Array.isArray(doc.title) ? doc.title[0] : doc.title;
    const title = stripHtml(rawTitle || doc.identifier);
    const creators = toStringArray(doc.creator).slice(0, 4);
    const subjects = toStringArray(doc.subject).slice(0, 6);
    const collections = toStringArray(doc.collection).slice(0, 4);
    const desc = stripHtml(doc.description);

    records.push({
      id: `ia:${doc.identifier}`,
      title: truncateText(title, 150),
      url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      sourceId: 'internet_archive',
      sourceName: 'Internet Archive',
      tier: 'archive',
      lens,
      date: cleanDateString(doc.date),
      snippet: truncateText(
        desc ||
          `Archive item (${doc.mediatype || 'record'})${
            subjects.length ? ` — Subjects: ${subjects.join(', ')}` : ''
          }`,
        320,
      ),
      authors: creators,
      tags: [...subjects.slice(0, 4), ...collections.slice(0, 2)],
      rawEntities: [...creators, ...subjects],
      metadata: {
        ...(doc.mediatype ? { mediatype: doc.mediatype } : {}),
        ...(typeof doc.downloads === 'number' ? { downloads: doc.downloads } : {}),
      },
    });
  }

  return records;
}
