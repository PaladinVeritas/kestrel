import { lookup } from 'node:dns/promises';
import { FreeWebProvider, SearchLens, SearchRecord } from '@/types/search';
import { isDisallowedHostname } from '@/lib/security';
import {
  buildNameOrClause,
  detectOsintTarget,
  extractLinkedSocialUrls,
  extractRealNameAliasFromTitle,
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
  /** True when the URL came from a user-supplied header rather than server env. */
  customSearxng?: boolean;
  deepSocialDork?: boolean;
  hideProviderLabel?: boolean;
}

async function assertPublicSearxngHost(baseUrl: string): Promise<void> {
  const host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    process.env.NODE_ENV !== 'production' &&
    (host === 'localhost' || host === '127.0.0.1' || host === '::1')
  ) {
    return;
  }
  const addresses = await lookup(host, { all: true, verbatim: true });
  if (
    addresses.length === 0 ||
    addresses.some((entry) => isDisallowedHostname(entry.address))
  ) {
    throw new Error('Rejected SearXNG URL: host resolves to a private or internal address');
  }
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

    if (config.customSearxng) {
      await assertPublicSearxngHost(base);
    }

    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        publishedDate?: string;
      }>;
      unresponsive_engines?: unknown;
    }>(
      // language=all: never let an instance's default language hide regional pages.
      `${base}/search?q=${encodeURIComponent(query)}&format=json&language=all`,
      config.customSearxng ? { redirect: 'manual' } : {},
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

  // Pass-through: the main web search always sends the prompt as typed (quotes,
  // site: and -term included). Social/portfolio dorks only run alongside it.
  const webQuery = (rawPrompt || clean).replace(/^(?:person|people):\s*/i, '').trim();
  const unquotedClean =
    ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() || clean;
  const isTwoWord = !target && isTwoWordEntityQuery(rawPrompt || clean);
  const isPersonLike =
    target?.kind === 'person' || (lens === 'osint' && isTwoWord);
  const nameClause = isPersonLike
    ? buildNameOrClause(target?.kind === 'person' ? target.value : unquotedClean)
    : '';
  const handleClause =
    target?.kind === 'handle'
      ? buildHandleWebClause(target.value, target.platformHint)
      : '';

  // Never fire parallel multi-pass bursts at SearXNG: SearXNG already fans out to upstream
  // engines per request, so parallel calls from one IP trigger immediate upstream CAPTCHA/429s.
  const isDorkLens = lens === 'osint' || lens === 'all';
  let rawItems: RawWebItem[] = [];

  if (provider !== 'searxng' && isDorkLens && nameClause) {
    const passes: Array<{ name: string; q: string; limit: number }> = [
      { name: 'web', q: webQuery, limit: 10 },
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
  } else if (provider !== 'searxng' && isDorkLens && handleClause) {
    const passes: Array<{ name: string; q: string; limit: number }> = [
      { name: 'web', q: webQuery, limit: 10 },
      {
        name: 'social',
        q: `${handleClause} (site:instagram.com OR site:facebook.com OR site:tiktok.com OR site:x.com OR site:youtube.com OR site:linkedin.com OR site:flickr.com OR site:behance.net OR site:linktr.ee)${suffix}`,
        limit: 10,
      },
    ];
    rawItems = (await runParallelWebPasses(passes, config, ctx)).slice(0, 22);
  } else {
    // SearXNG merges several engines into ~30-60 results; keep them all.
    const singleLimit = provider === 'searxng' ? 60 : 10;
    rawItems = await executeProviderSearch(webQuery, config, singleLimit, ctx);

    // Thorough-mode social top-up for a thin person/handle sweep. Runs
    // sequentially (never a parallel burst, which SearXNG rate-limits).
    const dorkClause = nameClause || handleClause;
    if (
      provider === 'searxng' &&
      ctx?.thorough &&
      dorkClause &&
      (lens === 'osint' || target?.kind === 'handle') &&
      rawItems.length < 8 &&
      !ctx.signal?.aborted
    ) {
      await new Promise((r) => setTimeout(r, 150));
      if (!ctx.signal?.aborted) {
        try {
          const socialPass = await executeProviderSearch(
            `${dorkClause} (site:facebook.com OR site:instagram.com OR site:linkedin.com OR site:youtube.com OR site:x.com OR site:tiktok.com)${suffix}`,
            config,
            singleLimit,
            ctx,
          );
          const seenUrls = new Set(rawItems.map((it) => normalizeUrlKey(it.url)));
          for (const item of socialPass) {
            const key = normalizeUrlKey(item.url);
            if (seenUrls.has(key)) continue;
            seenUrls.add(key);
            rawItems.push({ ...item, passName: 'social' });
          }
        } catch {
          // Keep existing hits
        }
      }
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
