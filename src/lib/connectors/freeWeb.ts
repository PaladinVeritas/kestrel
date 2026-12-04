import { FreeWebProvider, SearchLens, SearchRecord } from '@/types/search';
import {
  buildNameOrClause,
  detectOsintTarget,
  extractLinkedSocialUrls,
  extractRealNameAliasFromTitle,
  foldDiacritics,
  isTwoWordEntityQuery,
} from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import { normalizeUrlForDedup } from '@/lib/recordMerge';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

export function isServerWebSearchConfigured(): boolean {
  return Boolean(
    process.env.SEARXNG_URL?.trim() ||
      process.env.TAVILY_API_KEY?.trim() ||
      process.env.BRAVE_SEARCH_API_KEY?.trim() ||
      process.env.SERPER_API_KEY?.trim(),
  );
}

export interface FreeWebConfig {
  provider: FreeWebProvider;
  apiKey?: string;
  searxngUrl?: string;
  deepSocialDork?: boolean;
  hideProviderLabel?: boolean;
}

const PROVIDER_LABEL: Record<Exclude<FreeWebProvider, 'none'>, string> = {
  tavily: 'Tavily',
  brave: 'Brave',
  serper: 'Serper',
  searxng: 'SearXNG',
};

interface RawWebItem {
  title: string;
  url: string;
  snippet: string;
  date?: string;
  passName?: string;
}

interface PlatformClassification {
  label: string;
  isSocialProfile: boolean;
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'web';
  }
}

function normalizeUrlKey(rawUrl: string): string {
  return normalizeUrlForDedup(rawUrl);
}

export function classifyWebPlatform(rawUrl: string): PlatformClassification | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.toLowerCase();

    if (host.endsWith('linkedin.com')) {
      if (path.startsWith('/in/')) {
        return { label: 'LinkedIn Profile', isSocialProfile: true };
      }
      if (path.startsWith('/company/')) {
        return { label: 'LinkedIn Org', isSocialProfile: true };
      }
      return { label: 'LinkedIn', isSocialProfile: true };
    }
    if (host.endsWith('instagram.com')) {
      return { label: 'Instagram', isSocialProfile: true };
    }
    if (host.endsWith('facebook.com') || host === 'fb.com') {
      return { label: 'Facebook', isSocialProfile: true };
    }
    if (host === 'x.com' || host.endsWith('twitter.com')) {
      return { label: 'X / Twitter', isSocialProfile: true };
    }
    if (host.endsWith('tiktok.com')) {
      return { label: 'TikTok', isSocialProfile: true };
    }
    if (host.endsWith('behance.net')) {
      return { label: 'Behance', isSocialProfile: true };
    }
    if (host.endsWith('500px.com')) {
      return { label: '500px', isSocialProfile: true };
    }
    if (host.endsWith('flickr.com')) {
      return { label: 'Flickr', isSocialProfile: true };
    }
    if (host.endsWith('dribbble.com')) {
      return { label: 'Dribbble', isSocialProfile: true };
    }
    if (host.endsWith('vimeo.com')) {
      return { label: 'Vimeo', isSocialProfile: true };
    }
    if (host.endsWith('linktr.ee')) {
      return { label: 'Linktree', isSocialProfile: true };
    }
    if (host.endsWith('about.me')) {
      return { label: 'About.me', isSocialProfile: true };
    }
    if (host.endsWith('youtube.com') || host === 'youtu.be') {
      return { label: 'YouTube', isSocialProfile: true };
    }
    if (host.endsWith('github.com')) {
      return { label: 'GitHub', isSocialProfile: true };
    }
    if (host.endsWith('medium.com') || host.endsWith('substack.com')) {
      return { label: 'Editorial', isSocialProfile: false };
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeSearxngBase(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `http://${cleaned}`;
}

function formatUnresponsiveEngines(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return '';
  const parts: string[] = [];
  for (const entry of raw) {
    if (Array.isArray(entry) && entry.length > 0) {
      const name = String(entry[0] ?? '').trim();
      const reason = String(entry[1] ?? '').trim();
      if (name) parts.push(reason ? `${name} (${reason})` : name);
    } else if (entry && typeof entry === 'object' && 'value' in entry) {
      const val = (entry as { value?: unknown }).value;
      if (Array.isArray(val) && val.length > 0) {
        const name = String(val[0] ?? '').trim();
        const reason = String(val[1] ?? '').trim();
        if (name) parts.push(reason ? `${name} (${reason})` : name);
      }
    } else if (typeof entry === 'string' && entry.trim()) {
      parts.push(entry.trim());
    }
  }
  return parts.join(', ');
}

async function executeProviderSearch(
  query: string,
  config: FreeWebConfig,
  limit: number,
  ctx?: ConnectorRunContext,
): Promise<RawWebItem[]> {
  const provider = config.provider;
  if (provider === 'none') return [];
  const timeoutMs = resolveTimeoutMs(5200, ctx, 8500);

  if (provider === 'searxng') {
    const base = normalizeSearxngBase(config.searxngUrl);
    if (!base) return [];

    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        publishedDate?: string;
      }>;
      unresponsive_engines?: unknown;
    }>(
      `${base}/search?q=${encodeURIComponent(query)}&format=json`,
      {},
      timeoutMs,
      ctx?.signal,
    );

    const items = (data?.results ?? [])
      .filter((r) => r.url && r.title)
      .slice(0, limit)
      .map((r) => ({
        title: stripHtml(r.title!),
        url: r.url!,
        snippet: stripHtml(r.content),
        date: cleanDateString(r.publishedDate),
      }));

    if (items.length === 0) {
      const engineErrors = formatUnresponsiveEngines(data?.unresponsive_engines);
      if (engineErrors) {
        throw new Error(
          config.hideProviderLabel
            ? 'Live Web search temporarily throttled'
            : `SearXNG engines throttled: ${engineErrors}`,
        );
      }
    }

    return items;
  }

  const key = config.apiKey?.trim();
  if (!key) return [];

  if (provider === 'tavily') {
    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        published_date?: string;
      }>;
    }>(
      'https://api.tavily.com/search',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: key,
          query,
          search_depth: 'basic',
          max_results: limit,
        }),
      },
      timeoutMs,
      ctx?.signal,
    );

    return (data?.results ?? [])
      .filter((r) => r.url && r.title)
      .slice(0, limit)
      .map((r) => ({
        title: stripHtml(r.title!),
        url: r.url!,
        snippet: stripHtml(r.content),
        date: cleanDateString(r.published_date),
      }));
  }

  if (provider === 'brave') {
    const params = new URLSearchParams({
      q: query,
      count: String(limit),
    });
    const data = await fetchJsonWithTimeout<{
      web?: {
        results?: Array<{
          title?: string;
          url?: string;
          description?: string;
          age?: string;
        }>;
      };
    }>(
      `https://api.search.brave.com/res/v1/web/search?${params.toString()}`,
      {
        headers: {
          'X-Subscription-Token': key,
        },
      },
      timeoutMs,
      ctx?.signal,
    );

    return (data?.web?.results ?? [])
      .filter((r) => r.url && r.title)
      .slice(0, limit)
      .map((r) => ({
        title: stripHtml(r.title!),
        url: r.url!,
        snippet: stripHtml(r.description),
        date: r.age,
      }));
  }

  // Serper (Google SERP free tier)
  const data = await fetchJsonWithTimeout<{
    organic?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      date?: string;
    }>;
  }>(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: {
        'X-API-KEY': key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: query,
        num: limit,
      }),
    },
    timeoutMs,
    ctx?.signal,
  );

  return (data?.organic ?? [])
    .filter((r) => r.link && r.title)
    .slice(0, limit)
    .map((r) => ({
      title: stripHtml(r.title!),
      url: r.link!,
      snippet: stripHtml(r.snippet),
      date: cleanDateString(r.date),
    }));
}

export async function searchFreeWeb(
  query: string,
  lens: SearchLens,
  config: FreeWebConfig,
  rawPrompt?: string,
  ctx?: ConnectorRunContext,
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const clean = query.trim();
  if (!clean) return { records: [] };

  if (config.provider === 'none') {
    return {
      records: [],
      skippedReason: 'Live Web API disabled in Settings',
    };
  }

  const provider = config.provider;
  const label = config.hideProviderLabel ? 'Web' : PROVIDER_LABEL[provider];
  const sourceDisplayName = config.hideProviderLabel
    ? 'Live Web'
    : `Live Web (${label})`;
  const idPrefix = config.hideProviderLabel ? 'web' : provider;

  if (provider === 'searxng') {
    const base = normalizeSearxngBase(config.searxngUrl);
    if (!base) {
      return {
        records: [],
        skippedReason:
          'Add your SearXNG instance URL or pick Serper/Brave/Tavily in Settings for Live Web API',
      };
    }
  } else if (!config.apiKey?.trim()) {
    return {
      records: [],
      skippedReason:
        'Add a free Serper (Google SERP, 2.5k), Brave (2k/mo), Tavily (1k/mo), or SearXNG key in Settings to enable Live Web & Social Profiles',
    };
  }

  const target = detectOsintTarget(rawPrompt || clean, { lens });
  const ops = parseQueryOperators(rawPrompt || clean);
  const operatorSuffix = [
    ...ops.siteFilters.map((s) => `site:${s}`),
    ...ops.excludedDomains.map((d) => `-site:${d}`),
    ...ops.excludedTerms.map((t) => `-${t}`),
  ]
    .join(' ')
    .trim();
  const suffix = operatorSuffix ? ` ${operatorSuffix}` : '';

function buildHandleWebClause(handle: string, platformHint?: string): string {
  const variants = new Set<string>([`"${handle}"`]);
  if (/[_-]/.test(handle)) {
    const dotted = handle.replace(/[_-]+/g, '.');
    if (dotted !== handle) variants.add(`"${dotted}"`);
  } else if (handle.includes('.')) {
    const underscored = handle.replace(/\.+/g, '_');
    if (underscored !== handle) variants.add(`"${underscored}"`);
  }
  if (platformHint === 'reddit') {
    variants.add(`"u/${handle}"`);
  }
  const list = Array.from(variants).slice(0, 3);
  return list.length > 1 ? `(${list.join(' OR ')})` : list[0];
}

async function runParallelWebPasses(
  passes: Array<{ name: string; q: string; limit: number }>,
  config: FreeWebConfig,
  ctx?: ConnectorRunContext,
): Promise<RawWebItem[]> {
  const settled = await Promise.allSettled(
    passes.map(async (p) => {
      const items = await executeProviderSearch(p.q, config, p.limit, ctx);
      return items.map((item) => ({ ...item, passName: p.name }));
    }),
  );

  const seenUrls = new Set<string>();
  const combined: RawWebItem[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const item of res.value) {
      const key = normalizeUrlKey(item.url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      combined.push(item);
    }
  }

  if (combined.length === 0) {
    const firstRejected = settled.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    if (firstRejected && settled.every((r) => r.status === 'rejected')) {
      throw firstRejected.reason;
    }
  }

  return combined;
}

  const unquotedClean =
    ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() || clean;
  const isTwoWord = !target && isTwoWordEntityQuery(rawPrompt || clean);
  const hasDiacritics =
    foldDiacritics(unquotedClean).toLowerCase() !== unquotedClean.toLowerCase();

  // Never fire parallel multi-pass bursts at SearXNG: SearXNG already fans out to upstream
  // engines per request, so parallel calls from one IP trigger immediate upstream CAPTCHA/429s.
  const isPersonMultiPass =
    provider !== 'searxng' &&
    (target?.kind === 'person' || (lens === 'osint' && isTwoWord)) &&
    (lens === 'osint' || lens === 'all');
  const isHandleMultiPass =
    provider !== 'searxng' &&
    target?.kind === 'handle' &&
    (lens === 'osint' || lens === 'all');

  let rawItems: RawWebItem[] = [];

  if (isPersonMultiPass) {
    const entityValue = target?.kind === 'person' ? target.value : unquotedClean;
    const nameClause = buildNameOrClause(entityValue);
    const ctxStr =
      target?.kind === 'person'
        ? (target.contextTerms ?? []).slice(0, 3).join(' ')
        : '';

    const passes: Array<{ name: string; q: string; limit: number }> = [
      {
        name: 'web',
        q: `${nameClause}${ctxStr ? ` ${ctxStr}` : ''}${suffix}`,
        limit: 10,
      },
      {
        name: 'social',
        q: config.deepSocialDork
          ? `${nameClause} (site:linkedin.com/in OR site:instagram.com OR site:facebook.com OR site:x.com OR site:tiktok.com OR site:youtube.com OR site:github.com)${suffix}`
          : `${nameClause} (site:linkedin.com/in OR site:instagram.com OR site:facebook.com OR site:youtube.com OR site:tiktok.com OR site:github.com OR site:behance.net OR site:flickr.com OR site:500px.com OR site:x.com)${suffix}`,
        limit: config.deepSocialDork ? 8 : 10,
      },
    ];

    if (config.deepSocialDork) {
      passes.push({
        name: 'portfolio',
        q: `${nameClause} (site:behance.net OR site:500px.com OR site:flickr.com OR site:linktr.ee OR site:about.me OR site:vimeo.com OR site:dribbble.com OR site:medium.com)${suffix}`,
        limit: 8,
      });
    }

    rawItems = (await runParallelWebPasses(passes, config, ctx)).slice(0, 22);
  } else if (isHandleMultiPass && target) {
    const handleClause = buildHandleWebClause(target.value, target.platformHint);
    const ctxStr = (target.contextTerms ?? []).slice(0, 2).join(' ');
    const passes: Array<{ name: string; q: string; limit: number }> = [
      {
        name: 'web',
        q: `${handleClause}${ctxStr ? ` ${ctxStr}` : ''}${suffix}`,
        limit: 10,
      },
      {
        name: 'social',
        q: `${handleClause} (site:instagram.com OR site:facebook.com OR site:tiktok.com OR site:x.com OR site:youtube.com OR site:linkedin.com OR site:flickr.com OR site:behance.net OR site:linktr.ee)${suffix}`,
        limit: 10,
      },
    ];
    rawItems = (await runParallelWebPasses(passes, config, ctx)).slice(0, 22);
  } else {
    const singleLimit = provider === 'searxng' ? 24 : 10;
    const mergeSequentialItems = (incoming: RawWebItem[], passName?: string) => {
      const seenUrls = new Set(rawItems.map((it) => normalizeUrlKey(it.url)));
      for (const item of incoming) {
        const key = normalizeUrlKey(item.url);
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        rawItems.push(passName ? { ...item, passName } : item);
      }
    };

    // Thorough-mode top-up when a person/handle sweep came back thin. Runs
    // sequentially (never a parallel burst, which SearXNG rate-limits).
    const runSocialTopUp = async (clause: string) => {
      if (ctx?.signal?.aborted) return;
      await new Promise((r) => setTimeout(r, 150));
      if (ctx?.signal?.aborted) return;
      try {
        const socialPass = await executeProviderSearch(
          `${clause} (site:facebook.com OR site:instagram.com OR site:linkedin.com OR site:youtube.com OR site:x.com OR site:tiktok.com)${suffix}`,
          config,
          singleLimit,
          ctx,
        );
        mergeSequentialItems(socialPass, 'social');
      } catch {
        // Keep existing hits
      }
    };

    if (
      provider === 'searxng' &&
      (target?.kind === 'person' || (isTwoWord && hasDiacritics))
    ) {
      const entityValue = target?.kind === 'person' ? target.value : unquotedClean;
      const nameClause = buildNameOrClause(entityValue);
      const ctxStr =
        target?.kind === 'person'
          ? (target.contextTerms ?? []).slice(0, 3).join(' ')
          : '';
      const primaryQuery = `${nameClause}${ctxStr ? ` ${ctxStr}` : ''}${suffix}`;
      rawItems = await executeProviderSearch(
        primaryQuery,
        config,
        singleLimit,
        ctx,
      );

      // Single sequential broadening fallbacks (never parallel bursts on SearXNG)
      if (ctxStr && rawItems.length < 3 && !ctx?.signal?.aborted) {
        try {
          const fallbackItems = await executeProviderSearch(
            `${nameClause}${suffix}`,
            config,
            singleLimit,
            ctx,
          );
          mergeSequentialItems(fallbackItems);
        } catch {
          // Keep primary hits if sequential fallback times out
        }
      }

      if (
        rawItems.length < 2 &&
        nameClause.includes(' OR ') &&
        !ctx?.signal?.aborted
      ) {
        try {
          const simpleFallback = await executeProviderSearch(
            `"${entityValue}"${suffix}`,
            config,
            singleLimit,
            ctx,
          );
          mergeSequentialItems(simpleFallback);
        } catch {
          // Keep existing hits
        }
      }

      if (ctx?.thorough && lens === 'osint' && rawItems.length < 8) {
        await runSocialTopUp(nameClause);
      }
    } else if (target?.kind === 'handle') {
      const handleClause = buildHandleWebClause(target.value, target.platformHint);
      const ctxStr = (target.contextTerms ?? []).slice(0, 2).join(' ');
      const handleQuery = `${handleClause}${ctxStr ? ` ${ctxStr}` : ''}${suffix}`;
      rawItems = await executeProviderSearch(
        handleQuery,
        config,
        singleLimit,
        ctx,
      );

      if (provider === 'searxng' && ctx?.thorough && rawItems.length < 8) {
        await runSocialTopUp(handleClause);
      }
    } else {
      const generalQuery =
        ops.hasOperators && rawPrompt?.trim() ? rawPrompt.trim() : clean;
      rawItems = await executeProviderSearch(
        generalQuery,
        config,
        singleLimit,
        ctx,
      );
    }
  }

  return {
    records: rawItems.map((item, idx) => {
      const host = getHostname(item.url);
      const platform = classifyWebPlatform(item.url);
      const isSocial = Boolean(platform?.isSocialProfile);
      const discoveredName =
        target?.kind === 'handle'
          ? extractRealNameAliasFromTitle(item.title, target.value)
          : null;
      const linkedSocials = extractLinkedSocialUrls(item.snippet);
      const linkedHandles = linkedSocials
        .map((s) => s.handle)
        .filter((h): h is string => Boolean(h));

      return {
        id: `fw:${idPrefix}:${idx}:${encodeURIComponent(item.url).slice(0, 40)}`,
        title: truncateText(item.title || host, 155),
        url: item.url,
        sourceId: 'free_web',
        sourceName: sourceDisplayName,
        tier: isSocial ? 'community' : 'open_web',
        lens,
        date: item.date,
        snippet: truncateText(
          item.snippet ||
            (platform
              ? `${platform.label} match on ${host}.`
              : `Live web match on ${host}.`),
          330,
        ),
        authors: [host],
        tags: isSocial && platform
          ? [platform.label, 'Social OSINT', ...(config.hideProviderLabel ? [] : [label])]
          : [
              ...(config.hideProviderLabel ? ['Live Web'] : [label]),
              host,
              ...(platform ? [platform.label] : []),
            ],
        rawEntities: [
          host,
          ...(platform ? [platform.label] : []),
          ...(discoveredName ? [discoveredName] : []),
          ...linkedSocials.flatMap((s) => [s.url, ...(s.handle ? [`@${s.handle}`] : [])]),
        ],
        metadata: {
          ...(item.passName ? { dorkPass: item.passName } : {}),
          ...(platform ? { platform: platform.label } : {}),
          ...(discoveredName ? { discoveredName } : {}),
          ...(linkedSocials.length > 0
            ? {
                linkedSocials: linkedSocials
                  .map((s) => `${s.platform}:${s.url}`)
                  .join(' | '),
              }
            : {}),
          ...(linkedHandles.length > 0
            ? { discoveredHandles: linkedHandles.join(',') }
            : {}),
        },
      };
    }),
  };
}
