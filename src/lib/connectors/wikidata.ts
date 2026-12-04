import { SearchLens, SearchRecord } from '@/types/search';
import { detectOsintTarget, foldDiacritics } from '@/lib/osintDetect';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  truncateText,
} from './http';

interface WikidataSearchItem {
  id?: string;
  label?: string;
  description?: string;
  aliases?: string[];
  concepturi?: string;
}

interface WikidataSearchResponse {
  search?: WikidataSearchItem[];
}

interface WikidataEntityClaim {
  mainsnak?: {
    datavalue?: {
      value?: unknown;
    };
  };
}

interface WikidataEntityDetail {
  id?: string;
  labels?: Record<string, { value?: string }>;
  descriptions?: Record<string, { value?: string }>;
  aliases?: Record<string, Array<{ value?: string }>>;
  sitelinks?: Record<string, { title?: string }>;
  claims?: Record<string, WikidataEntityClaim[]>;
}

interface WikidataEntitiesResponse {
  entities?: Record<string, WikidataEntityDetail>;
}

interface WikidataSparqlResponse {
  results?: {
    bindings?: Array<Record<string, { value?: string }>>;
  };
}

interface WikidataCirrusSearchResponse {
  query?: {
    search?: Array<{ title?: string }>;
  };
}

function escapeSparqlString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function firstClaimString(
  detail: WikidataEntityDetail | undefined,
  prop: string,
): string {
  const val = detail?.claims?.[prop]?.[0]?.mainsnak?.datavalue?.value;
  return typeof val === 'string' ? val.trim() : '';
}

function buildHandleWikidataRecord(opts: {
  qid: string;
  label: string;
  desc: string;
  handle: string;
  tw?: string;
  ig?: string;
  tt?: string;
  yt?: string;
  fb?: string;
  gh?: string;
  bsky?: string;
  site?: string;
  wikiTitle?: string;
  lens: SearchLens;
}): SearchRecord {
  const { qid, label, desc, handle, tw, ig, tt, yt, fb, gh, bsky, site, wikiTitle, lens } = opts;
  const linked: string[] = [
    tt ? `TikTok: @${tt}` : null,
    ig ? `Instagram: @${ig}` : null,
    tw ? `X: @${tw}` : null,
    gh ? `GitHub: @${gh}` : null,
    bsky ? `Bluesky: @${bsky}` : null,
    fb ? `Facebook: ${fb}` : null,
    yt ? `YouTube: ${yt}` : null,
  ].filter((x): x is string => Boolean(x));

  const snippetParts = [
    `${desc || 'Structured Wikidata identity record'} (${qid})`,
    linked.length > 0 ? `Linked accounts — ${linked.join(' · ')}` : null,
    site ? `Site: ${site}` : null,
    wikiTitle ? `Wikipedia: ${wikiTitle}` : null,
  ].filter(Boolean);

  return {
    id: `wd:${qid}`,
    title: truncateText(`${label} (@${handle}) — Verified Wikidata Identity`, 155),
    url: `https://www.wikidata.org/wiki/${encodeURIComponent(qid)}`,
    sourceId: 'wikidata',
    sourceName: 'Wikidata Entities',
    tier: 'archive',
    lens,
    snippet: truncateText(snippetParts.join(' · '), 340),
    authors: [label],
    tags: [
      'Wikidata',
      qid,
      'Cross-Platform ID',
      ...(wikiTitle ? ['Wikipedia'] : []),
    ],
    rawEntities: Array.from(
      new Set(
        [
          label,
          handle,
          ...(tt ? [`@${tt}`] : []),
          ...(ig ? [`@${ig}`] : []),
          ...(tw ? [`@${tw}`] : []),
          ...(gh ? [`@${gh}`] : []),
        ].filter(Boolean),
      ),
    ),
    metadata: {
      qid,
      osintExact: 1,
      discoveredName: label,
      ...(site ? { officialSite: site } : {}),
    },
  };
}

async function searchWikidataSocialHandle(
  handle: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const cleanHandle = handle.trim();
  if (!cleanHandle) return [];

  const handleVariants = Array.from(
    new Set([cleanHandle, cleanHandle.toLowerCase()]),
  ).slice(0, 2);
  const valuesClause = handleVariants
    .map((h) => `"${escapeSparqlString(h)}"`)
    .join(' ');

  const sparql = `SELECT ?item ?itemLabel ?itemDescription ?tw ?ig ?tt ?yt ?fb ?gh ?bsky ?site ?wiki WHERE {
    VALUES ?prop { wdt:P7085 wdt:P2002 wdt:P2003 wdt:P2037 wdt:P12361 wdt:P2013 }
    VALUES ?h { ${valuesClause} }
    ?item ?prop ?h .
    OPTIONAL { ?item wdt:P2002 ?tw . }
    OPTIONAL { ?item wdt:P2003 ?ig . }
    OPTIONAL { ?item wdt:P7085 ?tt . }
    OPTIONAL { ?item wdt:P2397 ?yt . }
    OPTIONAL { ?item wdt:P2013 ?fb . }
    OPTIONAL { ?item wdt:P2037 ?gh . }
    OPTIONAL { ?item wdt:P12361 ?bsky . }
    OPTIONAL { ?item wdt:P856 ?site . }
    OPTIONAL { ?wiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  } LIMIT 3`;

  try {
    const sparqlRes = await fetchJsonWithTimeout<WikidataSparqlResponse>(
      `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`,
      {
        headers: {
          Accept: 'application/sparql-results+json',
        },
      },
      resolveTimeoutMs(3200, ctx, 6000),
      ctx?.signal,
    );

    const seenQids = new Set<string>();
    const records: SearchRecord[] = [];
    for (const row of sparqlRes.results?.bindings ?? []) {
      const uri = row.item?.value || '';
      const qid = uri.split('/').pop() || '';
      const label = row.itemLabel?.value?.trim();
      if (!qid || !/^Q\d+$/.test(qid) || !label || seenQids.has(qid)) continue;
      seenQids.add(qid);

      const wikiUri = row.wiki?.value || '';
      const wikiTitle = wikiUri
        ? decodeURIComponent(wikiUri.split('/wiki/').pop() || '').replace(/_/g, ' ')
        : '';

      records.push(
        buildHandleWikidataRecord({
          qid,
          label,
          desc: row.itemDescription?.value?.trim() || '',
          handle: cleanHandle,
          tw: row.tw?.value?.trim(),
          ig: row.ig?.value?.trim(),
          tt: row.tt?.value?.trim(),
          yt: row.yt?.value?.trim(),
          fb: row.fb?.value?.trim(),
          gh: row.gh?.value?.trim(),
          bsky: row.bsky?.value?.trim(),
          site: row.site?.value?.trim(),
          wikiTitle,
          lens,
        }),
      );
    }
    if (records.length > 0) return records;
  } catch {
    // Fall back to www.wikidata.org statement search if SPARQL is temporarily throttled
  }

  // Fallback via MediaWiki CirrusSearch haswbstatement (all CORS-open on www.wikidata.org)
  try {
    const stmtParts = ['P7085', 'P2002', 'P2003', 'P2037'].map(
      (p) => `haswbstatement:${p}=${cleanHandle}`,
    );
    const searchParams = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: stmtParts.join(' OR '),
      format: 'json',
      limit: '3',
      origin: '*',
    });
    const cirrus = await fetchJsonWithTimeout<WikidataCirrusSearchResponse>(
      `https://www.wikidata.org/w/api.php?${searchParams.toString()}`,
      {},
      resolveTimeoutMs(2400, ctx, 4500),
      ctx?.signal,
    );
    const qids = (cirrus.query?.search ?? [])
      .map((s) => s.title?.trim() || '')
      .filter((t) => /^Q\d+$/.test(t))
      .slice(0, 3);
    if (qids.length === 0) return [];

    const detailParams = new URLSearchParams({
      action: 'wbgetentities',
      ids: qids.join('|'),
      props: 'labels|descriptions|sitelinks|claims',
      languages: 'en',
      format: 'json',
      origin: '*',
    });
    const details = await fetchJsonWithTimeout<WikidataEntitiesResponse>(
      `https://www.wikidata.org/w/api.php?${detailParams.toString()}`,
      {},
      resolveTimeoutMs(2000, ctx, 4000),
      ctx?.signal,
    );
    const records: SearchRecord[] = [];
    for (const qid of qids) {
      const d = details.entities?.[qid];
      const label = d?.labels?.en?.value?.trim() || qid;
      records.push(
        buildHandleWikidataRecord({
          qid,
          label,
          desc: d?.descriptions?.en?.value?.trim() || '',
          handle: cleanHandle,
          tw: firstClaimString(d, 'P2002'),
          ig: firstClaimString(d, 'P2003'),
          tt: firstClaimString(d, 'P7085'),
          yt: firstClaimString(d, 'P2397'),
          fb: firstClaimString(d, 'P2013'),
          gh: firstClaimString(d, 'P2037'),
          bsky: firstClaimString(d, 'P12361'),
          site: firstClaimString(d, 'P856'),
          wikiTitle: d?.sitelinks?.enwiki?.title?.trim(),
          lens,
        }),
      );
    }
    return records;
  } catch {
    return [];
  }
}

export async function searchWikidata(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
  rawPrompt?: string,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const target = rawPrompt
    ? detectOsintTarget(rawPrompt, { lens })
    : detectOsintTarget(clean, { lens });

  if (target?.kind === 'handle') {
    return searchWikidataSocialHandle(target.value, lens, ctx);
  }

  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: clean,
    language: 'en',
    format: 'json',
    limit: '8',
    origin: '*',
  });

  const wdSearch = await fetchJsonWithTimeout<WikidataSearchResponse>(
    `https://www.wikidata.org/w/api.php?${params.toString()}`,
    {},
    resolveTimeoutMs(3200, ctx, 6500),
    ctx?.signal,
  );

  let hits = (wdSearch.search ?? []).filter(
    (h) => h.id && h.label,
  );
  const foldedClean = foldDiacritics(clean);
  if (
    hits.length === 0 &&
    foldedClean.toLowerCase() !== clean.toLowerCase() &&
    !ctx?.signal?.aborted
  ) {
    try {
      const asciiParams = new URLSearchParams({
        action: 'wbsearchentities',
        search: foldedClean,
        language: 'en',
        format: 'json',
        limit: '8',
        origin: '*',
      });
      const asciiRes = await fetchJsonWithTimeout<WikidataSearchResponse>(
        `https://www.wikidata.org/w/api.php?${asciiParams.toString()}`,
        {},
        resolveTimeoutMs(2200, ctx, 4000),
        ctx?.signal,
      );
      hits = (asciiRes.search ?? []).filter((h) => h.id && h.label);
    } catch {
      // Keep empty Wikidata hits if ASCII fallback fails
    }
  }
  if (hits.length === 0) return [];

  const detailIds = hits.slice(0, 6).map((h) => h.id!).join('|');
  let detailsById: Record<string, WikidataEntityDetail> = {};
  if (detailIds && !ctx?.signal?.aborted) {
    try {
      const detailParams = new URLSearchParams({
        action: 'wbgetentities',
        ids: detailIds,
        props: 'descriptions|aliases|sitelinks|claims',
        languages: 'en',
        format: 'json',
        origin: '*',
      });
      const detailRes = await fetchJsonWithTimeout<WikidataEntitiesResponse>(
        `https://www.wikidata.org/w/api.php?${detailParams.toString()}`,
        {},
        resolveTimeoutMs(2000, ctx, 4500),
        ctx?.signal,
      );
      detailsById = detailRes.entities ?? {};
    } catch {
      // Gracefully fall back to wbsearchentities summary
    }
  }

  const wdRecords: SearchRecord[] = hits.map((hit) => {
    const id = hit.id!;
    const label = hit.label!.trim();
    const detail = detailsById[id];

    const desc =
      detail?.descriptions?.en?.value?.trim() ||
      hit.description?.trim() ||
      'Structured Wikidata entity record.';

    const detailAliases = (detail?.aliases?.en ?? [])
      .map((a) => a.value?.trim())
      .filter((v): v is string => Boolean(v));
    const aliases = Array.from(
      new Set([...(hit.aliases ?? []), ...detailAliases]),
    ).filter((a) => a.toLowerCase() !== label.toLowerCase());

    const officialSite = firstClaimString(detail, 'P856');
    const enWikiTitle = detail?.sitelinks?.enwiki?.title?.trim() || '';
    const tw = firstClaimString(detail, 'P2002');
    const ig = firstClaimString(detail, 'P2003');
    const tt = firstClaimString(detail, 'P7085');
    const yt = firstClaimString(detail, 'P2397');
    const fb = firstClaimString(detail, 'P2013');
    const gh = firstClaimString(detail, 'P2037');
    const bsky = firstClaimString(detail, 'P12361');

    const linkedSocialSummary = [
      tw ? `X: @${tw}` : null,
      ig ? `IG: @${ig}` : null,
      tt ? `TikTok: @${tt}` : null,
      bsky ? `Bluesky: @${bsky}` : null,
      fb ? `FB: ${fb}` : null,
      gh ? `GitHub: @${gh}` : null,
      yt ? `YT: ${yt}` : null,
    ].filter((v): v is string => Boolean(v));

    const discoveredHandles = Array.from(
      new Set([tw, ig, tt, bsky, fb, gh].filter(Boolean)),
    );

    const snippetParts = [
      `${desc} (${id})`,
      linkedSocialSummary.length > 0
        ? `Socials — ${linkedSocialSummary.join(' · ')}`
        : null,
      aliases.length ? `Also known as: ${aliases.slice(0, 4).join(', ')}` : null,
      officialSite ? `Official site: ${officialSite}` : null,
      enWikiTitle ? `Wikipedia: ${enWikiTitle}` : null,
    ].filter(Boolean);

    return {
      id: `wd:${id}`,
      title: truncateText(label, 150),
      url: `https://www.wikidata.org/wiki/${encodeURIComponent(id)}`,
      sourceId: 'wikidata',
      sourceName: 'Wikidata Entities',
      tier: 'archive',
      lens,
      snippet: truncateText(snippetParts.join(' · '), 340),
      authors: [],
      tags: [
        'Wikidata',
        id,
        ...(officialSite ? ['Official Site'] : []),
        ...(linkedSocialSummary.length > 0 ? ['Social Claims'] : []),
      ],
      rawEntities: [
        label,
        ...aliases.slice(0, 4),
        ...discoveredHandles.map((h) => `@${h}`),
      ],
      metadata: {
        qid: id,
        ...(officialSite ? { officialSite } : {}),
        ...(discoveredHandles.length > 0
          ? { discoveredHandles: discoveredHandles.join(',') }
          : {}),
      },
    };
  });

  return wdRecords;
}
