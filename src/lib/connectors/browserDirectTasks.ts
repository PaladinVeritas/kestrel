import {
  QueryPlan,
  SearchLens,
  ExecutionOrigin,
  SearchRecord,
  SourceId,
  SourceStatus,
  SourceTier,
} from '@/types/search';
import { HANDLE_SKIP_SOURCE_IDS, OsintTarget } from '@/lib/osintDetect';

import { inferModeFromLens, WORKSPACE_MODES } from '@/lib/modes';
import {
  ALL_SOURCES,
  SourceDescriptor,
  sourceRunsInLens,
} from '@/lib/sourcesMeta';
import { ConnectorRunContext } from './http';
import { searchCrossRef } from './crossRef';
import { searchDocumentCloud } from './documentCloud';
import { searchFederalRegister } from './federalRegister';
import { searchGleif } from './gleif';
import { searchHackerNews } from './hackerNews';
import { searchInternetArchive } from './internetArchive';
import { searchOpenAlex } from './openAlex';
import { searchOpenLibrary } from './openLibrary';
import { searchStackExchange } from './stackExchange';
import { searchOrcid } from './orcid';
import { searchWikidata } from './wikidata';
import { searchWikipedia } from './wikipedia';
import { searchWikisource } from './wikisource';

// Shared by the server sweep (connectors/index.ts) and the browser-direct sweep
// (clientSearch.ts), so the two can't drift apart on queries, lenses or gating.
// Must stay isomorphic: no server-only imports.

// Pass-through: every text API receives the same query, as typed (see queryPlan.ts).
export interface SweepQueries {
  coreQ: string;
}

export function deriveSweepQueries(queryPlan: QueryPlan): SweepQueries {
  return { coreQ: queryPlan.coreQuery || queryPlan.originalPrompt };
}

export interface ConnectorTaskBase {
  sourceId: SourceId;
  sourceName: string;
  tier: SourceTier;
  cacheQuery: string;
  cacheLensSensitive?: boolean;
  cacheExtra?: string;
}

export interface BrowserDirectTask extends ConnectorTaskBase {
  run: (ctx: ConnectorRunContext) => Promise<SearchRecord[]>;
}

/** The 13 CORS-open, zero-key sources the browser can query directly. */
export function buildBrowserDirectTasks(
  q: SweepQueries,
  lens: SearchLens,
  originalPrompt: string,
  osintTarget: OsintTarget | null,
): BrowserDirectTask[] {
  const targetExtra = `${osintTarget?.kind ?? 'general'}:${originalPrompt}`;
  return [
    {
      sourceId: 'wikipedia',
      sourceName: 'Wikipedia',
      tier: 'archive',
      cacheQuery: q.coreQ,
      run: (ctx) => searchWikipedia(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'internet_archive',
      sourceName: 'Internet Archive',
      tier: 'archive',
      cacheQuery: q.coreQ,
      run: (ctx) => searchInternetArchive(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'open_library',
      sourceName: 'Open Library',
      tier: 'archive',
      cacheQuery: q.coreQ,
      run: (ctx) => searchOpenLibrary(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'wikisource',
      sourceName: 'Wikisource',
      tier: 'archive',
      cacheQuery: q.coreQ,
      run: (ctx) => searchWikisource(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'documentcloud',
      sourceName: 'DocumentCloud',
      tier: 'primary',
      cacheQuery: q.coreQ,
      run: (ctx) => searchDocumentCloud(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'federal_register',
      sourceName: 'Federal Register',
      tier: 'primary',
      cacheQuery: q.coreQ,
      run: (ctx) => searchFederalRegister(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'openalex',
      sourceName: 'OpenAlex',
      tier: 'scholarship',
      cacheQuery: q.coreQ,
      run: (ctx) => searchOpenAlex(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'crossref',
      sourceName: 'CrossRef',
      tier: 'scholarship',
      cacheQuery: q.coreQ,
      run: (ctx) => searchCrossRef(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'gleif',
      sourceName: 'GLEIF Corporate LEI',
      tier: 'primary',
      cacheQuery: q.coreQ,
      run: (ctx) => searchGleif(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'hackernews',
      sourceName: 'Hacker News',
      tier: 'community',
      cacheQuery: q.coreQ,
      cacheLensSensitive: true,
      cacheExtra: targetExtra,
      run: (ctx) => searchHackerNews(q.coreQ, lens, originalPrompt, ctx),
    },
    {
      sourceId: 'stackexchange',
      sourceName: 'Stack Exchange',
      tier: 'community',
      cacheQuery: q.coreQ,
      cacheLensSensitive: true,
      run: (ctx) => searchStackExchange(q.coreQ, lens, ctx),
    },
    {
      sourceId: 'wikidata',
      sourceName: 'Wikidata Entities',
      tier: 'archive',
      cacheQuery:
        osintTarget?.kind === 'handle' ? osintTarget.value : q.coreQ,
      cacheLensSensitive: true,
      cacheExtra: targetExtra,
      run: (ctx) => searchWikidata(q.coreQ, lens, ctx, originalPrompt),
    },
    {
      sourceId: 'orcid',
      sourceName: 'ORCID Researchers',
      tier: 'scholarship',
      cacheQuery: q.coreQ,
      run: (ctx) => searchOrcid(q.coreQ, lens, ctx),
    },
  ];
}

const SOURCE_META = new Map(ALL_SOURCES.map((m) => [m.id, m]));

const modeLabel = (lens: SearchLens) =>
  WORKSPACE_MODES[inferModeFromLens(lens)].label;

function routingSkipMessage(meta: SourceDescriptor, lens: SearchLens): string {
  const modes = [
    ...(meta.triggers ? [] : [modeLabel('all')]),
    ...meta.modes.map(modeLabel),
  ];
  const runs = [
    modes.length ? `in ${modes.join(', ')}` : '',
    meta.triggers ? `when you search a ${meta.triggers.join(' or ')}` : '',
  ].filter(Boolean);
  return `Not used in ${modeLabel(lens)} — runs ${runs.join(', or ')}`;
}

export function skippedStatus(
  task: ConnectorTaskBase,
  message: string,
  origin: ExecutionOrigin,
  durationMs = 0,
): SourceStatus {
  return {
    sourceId: task.sourceId,
    sourceName: task.sourceName,
    tier: task.tier,
    status: 'skipped',
    count: 0,
    durationMs,
    message,
    executionOrigin: origin,
  };
}

/**
 * Settings / lens / handle-lookup gating shared by both sweeps. Returns the
 * skip status for a task that must not run, or null when it should run.
 */
export function gateConnectorTask(
  task: ConnectorTaskBase,
  opts: {
    lens: SearchLens;
    enabledSources: Record<SourceId, boolean>;
    osintTarget: OsintTarget | null;
    isThorough: boolean;
    origin: ExecutionOrigin;
  },
): SourceStatus | null {
  const { lens, enabledSources, osintTarget, isThorough, origin } = opts;

  if (enabledSources[task.sourceId] === false) {
    return skippedStatus(task, 'Disabled in Settings', origin);
  }

  const meta = SOURCE_META.get(task.sourceId);
  if (meta && !sourceRunsInLens(meta, lens, osintTarget)) {
    return skippedStatus(task, routingSkipMessage(meta, lens), origin);
  }

  if (
    !isThorough &&
    osintTarget?.kind === 'handle' &&
    HANDLE_SKIP_SOURCE_IDS.has(task.sourceId)
  ) {
    return skippedStatus(
      task,
      'Skipped for handle lookup (use Thorough to include)',
      origin,
    );
  }

  return null;
}
