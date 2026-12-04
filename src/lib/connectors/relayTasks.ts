import { SearchLens, SearchRecord } from '@/types/search';
import { OsintTarget } from '@/lib/osintDetect';
import { ConnectorRunContext } from './http';
import { ConnectorTaskBase, SweepQueries } from './browserDirectTasks';
import { searchYouTube } from './youtube';
import { FreeWebConfig, searchFreeWeb } from './freeWeb';
import { searchWiby } from './wiby';
import { searchProPublica } from './proPublica';
import { searchSecEdgar } from './secEdgar';
import { searchGdelt, searchWaybackCdx } from './gdeltWayback';
import { searchCourtListener } from './courtListener';
import { searchReddit } from './reddit';
import { searchLittleSis } from './littleSis';
import { searchPublicHandles } from './publicHandles';
import { searchDomainOsint } from './domainOsint';
import { searchGoogleNews } from './googleNews';

// The sources that aren't CORS-open. The server runs them; when the local relay
// is connected the browser runs the same list through it (clientSearch.ts loads
// this file lazily). Must stay isomorphic: no server-only imports.

export interface ConnectorTask extends ConnectorTaskBase {
  run: (
    ctx: ConnectorRunContext,
  ) => Promise<{
    records: SearchRecord[];
    skippedReason?: string;
    /** Shown in the status row when the source answered only in part. */
    note?: string;
  }>;
}

export function buildRelayTasks(options: {
  q: SweepQueries;
  lens: SearchLens;
  originalPrompt: string;
  osintTarget: OsintTarget | null;
  courtlistenerToken?: string;
  /** Omit to leave Live Web out (the server's SearXNG handles it). */
  freeWebConfig?: FreeWebConfig;
  /** True when the browser runs its own Handle Pivot subset. */
  skipBrowserDirectHandles: boolean;
}): ConnectorTask[] {
  const {
    q,
    lens,
    originalPrompt,
    osintTarget,
    courtlistenerToken,
    freeWebConfig,
    skipBrowserDirectHandles,
  } = options;
  const { coreQ, topicalCoreQ, topicalPrimaryQ, personHandleQ } = q;
  const targetKind = osintTarget?.kind ?? 'general';
  const ytQuery = osintTarget?.kind === 'domain' ? osintTarget.rootLabel : coreQ;
  const gdeltQuery = osintTarget?.kind === 'domain' ? osintTarget.rootLabel : coreQ;

  const tasks: ConnectorTask[] = [
    {
      sourceId: 'youtube',
      sourceName: 'YouTube',
      tier: 'open_web',
      cacheQuery: ytQuery,
      cacheLensSensitive: true,
      cacheExtra: `${targetKind}:${originalPrompt}`,
      run: async (ctx) => ({
        records: await searchYouTube(ytQuery, lens, ctx, originalPrompt),
      }),
    },
    {
      sourceId: 'google_news',
      sourceName: 'Google News Press',
      tier: 'open_web',
      cacheQuery: coreQ,
      cacheLensSensitive: true,
      cacheExtra: originalPrompt,
      run: (ctx) => searchGoogleNews(coreQ, lens, originalPrompt, ctx),
    },
    {
      sourceId: 'wiby',
      sourceName: 'Wiby Indie Web',
      tier: 'open_web',
      cacheQuery: topicalCoreQ,
      run: async (ctx) => ({
        records: await searchWiby(topicalCoreQ, lens, ctx),
      }),
    },
    {
      sourceId: 'propublica',
      sourceName: 'ProPublica 990s',
      tier: 'primary',
      cacheQuery: topicalPrimaryQ,
      run: async (ctx) => ({
        records: await searchProPublica(topicalPrimaryQ, lens, ctx),
      }),
    },
    {
      sourceId: 'sec_edgar',
      sourceName: 'SEC EDGAR',
      tier: 'primary',
      cacheQuery: topicalPrimaryQ,
      run: async (ctx) => ({
        records: await searchSecEdgar(topicalPrimaryQ, lens, ctx),
      }),
    },
    {
      sourceId: 'gdelt',
      sourceName: 'GDELT Global Press',
      tier: 'open_web',
      cacheQuery: gdeltQuery,
      cacheExtra: `${targetKind}:${originalPrompt}`,
      run: async (ctx) => ({
        records: await searchGdelt(gdeltQuery, lens, ctx, originalPrompt),
      }),
    },
    {
      sourceId: 'wayback',
      sourceName: 'Wayback CDX',
      tier: 'open_web',
      cacheQuery: originalPrompt,
      cacheLensSensitive: true,
      run: (ctx) => searchWaybackCdx(originalPrompt, lens, ctx),
    },
    {
      sourceId: 'courtlistener',
      sourceName: 'CourtListener',
      tier: 'primary',
      cacheQuery: topicalPrimaryQ,
      cacheExtra: courtlistenerToken ? 'has_tok' : 'no_tok',
      run: (ctx) =>
        searchCourtListener(topicalPrimaryQ, lens, courtlistenerToken, ctx),
    },
    {
      sourceId: 'littlesis',
      sourceName: 'LittleSis Power Map',
      tier: 'primary',
      cacheQuery: topicalPrimaryQ,
      run: async (ctx) => ({
        records: await searchLittleSis(topicalPrimaryQ, lens, ctx),
      }),
    },
    {
      sourceId: 'domain_osint',
      sourceName: 'Domain Recon (RDAP/DNS/CT)',
      tier: 'primary',
      cacheQuery: originalPrompt,
      run: (ctx) => searchDomainOsint(originalPrompt, lens, ctx),
    },
    {
      sourceId: 'reddit',
      sourceName: 'Reddit',
      tier: 'community',
      cacheQuery: coreQ,
      cacheLensSensitive: true,
      cacheExtra: `${targetKind}:${originalPrompt}`,
      run: async (ctx) => ({
        records: await searchReddit(coreQ, lens, originalPrompt, ctx),
      }),
    },
    {
      sourceId: 'public_handles',
      sourceName: 'Handle Pivot',
      tier: 'community',
      cacheQuery: personHandleQ,
      cacheLensSensitive: true,
      cacheExtra: `${targetKind}:${skipBrowserDirectHandles ? 'srv' : 'full'}:${originalPrompt}`,
      run: (ctx) =>
        searchPublicHandles(personHandleQ, lens, originalPrompt, ctx, {
          skipBrowserDirect: skipBrowserDirectHandles,
        }),
    },
  ];

  if (freeWebConfig) {
    tasks.splice(1, 0, {
      sourceId: 'free_web',
      sourceName: 'Live Web API',
      tier: 'open_web',
      cacheQuery: coreQ,
      cacheLensSensitive: true,
      cacheExtra: `${freeWebConfig.provider}:${freeWebConfig.deepSocialDork ? 'deep' : 'std'}:${freeWebConfig.searxngUrl || ''}:${originalPrompt}`,
      run: (ctx) => searchFreeWeb(coreQ, lens, freeWebConfig, originalPrompt, ctx),
    });
  }

  return tasks;
}
