import { SearchLens, SearchRecord } from '@/types/search';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface LittleSisEntity {
  id?: string | number;
  attributes?: {
    id?: number;
    name?: string;
    blurb?: string | null;
    summary?: string | null;
    website?: string | null;
    primary_ext?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    aliases?: string[] | null;
    types?: string[] | null;
    updated_at?: string | null;
  };
  links?: {
    self?: string;
  };
}

interface LittleSisResponse {
  data?: LittleSisEntity[];
}

export async function searchLittleSis(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const params = new URLSearchParams({ q: clean });
  const data = await fetchJsonWithTimeout<LittleSisResponse>(
    `https://littlesis.org/api/entities/search?${params.toString()}`,
    {},
    resolveTimeoutMs(4200, ctx, 8000),
    ctx?.signal,
  );

  const items = (data.data ?? []).slice(0, 12);
  return items
    .map((item): SearchRecord | null => {
      const attr = item.attributes;
      const name = attr?.name?.trim();
      const rawId = attr?.id ?? item.id;
      if (!name || !rawId) return null;

      const ext = attr?.primary_ext?.trim() || 'Entity';
      const types = (attr?.types ?? []).filter(Boolean);
      const aliases = (attr?.aliases ?? []).filter(
        (a) => a && a.toLowerCase() !== name.toLowerCase(),
      );
      const url =
        item.links?.self || `https://littlesis.org/entities/${String(rawId)}`;

      const dateSpan = [attr?.start_date, attr?.end_date]
        .filter(Boolean)
        .map((d) => String(d).replace(/-00/g, ''))
        .join('–');

      const snippetParts = [
        `${ext}${types.length ? ` (${types.slice(0, 3).join(', ')})` : ''}`,
        attr?.blurb?.trim() || null,
        attr?.summary?.trim() ? truncateText(attr.summary.trim(), 160) : null,
        aliases.length ? `Aliases: ${aliases.slice(0, 4).join(', ')}` : null,
        attr?.website?.trim() ? `Site: ${attr.website.trim()}` : null,
      ].filter(Boolean);

      return {
        id: `ls:${String(rawId)}`,
        title: truncateText(name, 150),
        url,
        sourceId: 'littlesis',
        sourceName: 'LittleSis Power Map',
        tier: 'primary',
        lens,
        date:
          cleanDateString(dateSpan || undefined) ||
          cleanDateString(attr?.updated_at || undefined),
        snippet: truncateText(
          snippetParts.join(' · ') ||
            'Public accountability profile on LittleSis power-mapping database.',
          340,
        ),
        authors: [],
        tags: ['LittleSis', ext, ...types.slice(0, 3)],
        rawEntities: [name, ...aliases.slice(0, 4), ...types.slice(0, 3)],
        metadata: {
          primaryExt: ext,
        },
      };
    })
    .filter((r): r is SearchRecord => r !== null);
}
