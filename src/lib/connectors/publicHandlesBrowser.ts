import { SearchLens, SearchRecord } from '@/types/search';
import {
  detectOsintTarget,
  foldDiacritics,
  isTwoWordEntityQuery,
} from '@/lib/osintDetect';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface GitHubUserProfile {
  login?: string;
  name?: string | null;
  html_url?: string;
  bio?: string | null;
  company?: string | null;
  blog?: string | null;
  location?: string | null;
  twitter_username?: string | null;
  public_repos?: number;
  followers?: number;
  type?: string;
  created_at?: string;
}

interface GitHubUserSearchResponse {
  items?: Array<{
    login?: string;
    html_url?: string;
    type?: string;
    id?: number;
  }>;
}

interface HnUserResponse {
  id?: string;
  created?: number;
  karma?: number;
  about?: string;
  submitted?: number[];
}

interface BlueskySearchResponse {
  actors?: Array<{
    did?: string;
    handle?: string;
    displayName?: string;
    description?: string;
    createdAt?: string;
  }>;
}

interface DevToUserResponse {
  id?: number;
  username?: string;
  name?: string;
  summary?: string;
  github_username?: string;
  twitter_username?: string;
  website_url?: string;
  location?: string;
  joined_at?: string;
}

interface FxTwitterResponse {
  code?: number;
  user?: {
    name?: string;
    screen_name?: string;
    description?: string;
    followers?: number;
    following?: number;
    tweets?: number;
    location?: string;
    joined?: string;
  };
}

type BlueskyActor = NonNullable<BlueskySearchResponse['actors']>[number];

function blueskyActorToRecord(
  actor: BlueskyActor,
  lens: SearchLens,
  exact: boolean,
): SearchRecord {
  const ah = actor.handle!;
  const dName = actor.displayName?.trim();
  const titleStr = dName ? `${dName} (@${ah})` : `@${ah}`;
  return {
    id: `bsky:${exact ? '' : 'search:'}${actor.did || ah}`,
    title: truncateText(`${titleStr} — Bluesky Profile`, 155),
    url: `https://bsky.app/profile/${encodeURIComponent(ah)}`,
    sourceId: 'public_handles',
    sourceName: 'Handle Pivot',
    tier: 'community',
    lens,
    date: cleanDateString(actor.createdAt),
    snippet: truncateText(
      [
        `Bluesky handle @${ah}`,
        actor.description?.trim() ? `Bio: ${stripHtml(actor.description)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      340,
    ),
    authors: [`@${ah}`],
    tags: ['Bluesky', 'Social Profile'],
    rawEntities: [ah, ...(dName ? [dName] : [])],
    metadata: exact
      ? {
          osintExact: 1,
          handle: ah,
          platform: 'bluesky',
          ...(dName ? { discoveredName: dName } : {}),
        }
      : { platform: 'bluesky', handle: ah, discoveredHandles: ah },
  };
}

export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(n));
}

/**
 * Empirically verified CORS-open (`access-control-allow-origin: *`) handle lookups
 * executed directly from the browser (or inline on server when clientDirectFetch is off).
 */
export async function searchBrowserDirectHandles(
  query: string,
  lens: SearchLens,
  rawPrompt: string,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const target = detectOsintTarget(rawPrompt, { lens });
  const timeoutMs = resolveTimeoutMs(3600, ctx, 6000);

  if (target?.kind === 'handle') {
    const handle = target.value;
    const hLower = handle.toLowerCase();
    const records: SearchRecord[] = [];

    const [ghRes, bskyRes, hnRes, devtoRes, fxRes] = await Promise.allSettled([
      fetchJsonWithTimeout<GitHubUserProfile>(
        `https://api.github.com/users/${encodeURIComponent(handle)}`,
        { headers: { Accept: 'application/vnd.github+json' } },
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<BlueskySearchResponse>(
        `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(handle)}&limit=4`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<HnUserResponse | null>(
        `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(handle)}.json`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<DevToUserResponse>(
        `https://dev.to/api/users/by_username?url=${encodeURIComponent(handle)}`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<FxTwitterResponse>(
        `https://api.fxtwitter.com/${encodeURIComponent(handle)}`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
    ]);

    // 1. GitHub
    if (ghRes.status === 'fulfilled' && ghRes.value?.login) {
      const u = ghRes.value;
      const login = u.login!;
      const display = u.name?.trim()
        ? `${u.name.trim()} (@${login})`
        : `@${login}`;
      const snippetParts = [
        `GitHub ${u.type || 'User'}`,
        u.public_repos != null ? `${u.public_repos} public repos` : null,
        u.followers != null ? `${formatCompactCount(u.followers)} followers` : null,
        u.company?.trim() ? `Org: ${u.company.trim()}` : null,
        u.location?.trim() ? `Location: ${u.location.trim()}` : null,
        u.blog?.trim() ? `Site: ${u.blog.trim()}` : null,
        u.bio?.trim() ? `Bio: ${u.bio.trim()}` : null,
      ].filter(Boolean);

      records.push({
        id: `gh:user:${login}`,
        title: truncateText(`${display} — GitHub Public Profile`, 155),
        url: u.html_url || `https://github.com/${encodeURIComponent(login)}`,
        sourceId: 'public_handles',
        sourceName: 'Handle Pivot',
        tier: 'community',
        lens,
        date: cleanDateString(u.created_at),
        snippet: truncateText(snippetParts.join(' · '), 340),
        authors: [`@${login}`],
        tags: [
          'GitHub',
          u.type || 'User',
          ...(u.company?.trim() ? [u.company.trim().replace(/^@/, '')] : []),
        ],
        rawEntities: [
          login,
          ...(u.name?.trim() ? [u.name.trim()] : []),
          ...(u.company?.trim() ? [u.company.trim().replace(/^@/, '')] : []),
        ],
        metadata: {
          osintExact: 1,
          handle: login,
          platform: 'github',
          ...(u.name?.trim() ? { discoveredName: u.name.trim() } : {}),
        },
      });
    }

    // 2. Bluesky
    if (bskyRes.status === 'fulfilled') {
      const exactActors = (bskyRes.value?.actors ?? []).filter((actor) => {
        const ah = actor.handle?.toLowerCase();
        return Boolean(
          ah && (ah === hLower || ah.startsWith(`${hLower}.`)),
        );
      });
      for (const actor of exactActors.slice(0, 2)) {
        records.push(blueskyActorToRecord(actor, lens, true));
      }
    }

    // 3. Hacker News User
    if (hnRes.status === 'fulfilled' && hnRes.value && hnRes.value.id) {
      const hnu = hnRes.value;
      const hnId = hnu.id!;
      const createdIso =
        typeof hnu.created === 'number' && hnu.created > 0
          ? new Date(hnu.created * 1000).toISOString().slice(0, 10)
          : undefined;
      const bio = stripHtml(hnu.about ?? '');

      records.push({
        id: `hnuser:${hnId}`,
        title: truncateText(`${hnId} — Hacker News User Profile`, 155),
        url: `https://news.ycombinator.com/user?id=${encodeURIComponent(hnId)}`,
        sourceId: 'public_handles',
        sourceName: 'Handle Pivot',
        tier: 'community',
        lens,
        date: createdIso,
        snippet: truncateText(
          [
            `HN Karma: ${hnu.karma ?? 0}`,
            hnu.submitted
              ? `${hnu.submitted.length} total submissions/comments`
              : null,
            bio ? `About: ${bio}` : 'No self-published bio.',
          ]
            .filter(Boolean)
            .join(' · '),
          340,
        ),
        authors: [hnId],
        tags: ['Hacker News User', `${hnu.karma ?? 0} karma`],
        rawEntities: [hnId],
        metadata: {
          osintExact: 1,
          handle: hnId,
          platform: 'hackernews',
        },
      });
    }

    // 4. DEV.to
    if (
      devtoRes.status === 'fulfilled' &&
      devtoRes.value?.username?.toLowerCase() === hLower
    ) {
      const u = devtoRes.value;
      const dName = u.name?.trim();
      records.push({
        id: `devto:${u.username}`,
        title: truncateText(
          `${dName ? `${dName} (@${u.username})` : `@${u.username}`} — DEV Community Profile`,
          155,
        ),
        url: `https://dev.to/${encodeURIComponent(u.username!)}`,
        sourceId: 'public_handles',
        sourceName: 'Handle Pivot',
        tier: 'community',
        lens,
        date: cleanDateString(u.joined_at),
        snippet: truncateText(
          [
            `DEV.to profile @${u.username}`,
            u.location?.trim() ? `Location: ${u.location.trim()}` : null,
            u.github_username ? `GitHub: @${u.github_username}` : null,
            u.twitter_username ? `X: @${u.twitter_username}` : null,
            u.website_url?.trim() ? `Site: ${u.website_url.trim()}` : null,
            u.summary?.trim() ? `Bio: ${stripHtml(u.summary)}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          340,
        ),
        authors: [`@${u.username}`],
        tags: ['DEV.to', 'Developer'],
        rawEntities: [u.username!, ...(dName ? [dName] : [])],
        metadata: {
          osintExact: 1,
          handle: u.username!,
          platform: 'devto',
          ...(dName ? { discoveredName: dName } : {}),
        },
      });
    }

    // 5. FxTwitter (best-effort rich X/Twitter profile JSON)
    if (
      fxRes.status === 'fulfilled' &&
      fxRes.value?.code === 200 &&
      fxRes.value.user?.screen_name?.toLowerCase() === hLower
    ) {
      const u = fxRes.value.user;
      const screen = u.screen_name!;
      const dName = u.name?.trim();
      const titleStr = dName ? `${dName} (@${screen})` : `@${screen}`;
      records.push({
        id: `x:fx:${screen.toLowerCase()}`,
        title: truncateText(`${titleStr} — X / Twitter Profile`, 155),
        url: `https://x.com/${encodeURIComponent(screen)}`,
        sourceId: 'public_handles',
        sourceName: 'Handle Pivot',
        tier: 'community',
        lens,
        date: cleanDateString(u.joined),
        snippet: truncateText(
          [
            `X / Twitter @${screen}`,
            u.followers != null ? `${formatCompactCount(u.followers)} followers` : null,
            u.tweets != null ? `${formatCompactCount(u.tweets)} posts` : null,
            u.location?.trim() ? `Location: ${u.location.trim()}` : null,
            u.description?.trim() ? `Bio: ${stripHtml(u.description)}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          340,
        ),
        authors: [`@${screen}`],
        tags: ['X / Twitter', 'Social Profile'],
        rawEntities: [screen, 'X / Twitter', ...(dName ? [dName] : [])],
        metadata: {
          osintExact: 1,
          handle: screen,
          platform: 'x',
          ...(dName && dName.toLowerCase() !== hLower
            ? { discoveredName: dName }
            : {}),
        },
      });
    }

    return records;
  }

  // Mode B: No explicit @handle, GitHub user search + Bluesky actor search in OSINT lens
  if (lens === 'osint') {
    const searchQ =
      target?.kind === 'domain'
        ? target.rootLabel
        : target?.kind === 'person'
          ? target.asciiValue || target.value
          : foldDiacritics(query.replace(/"/g, '').trim());
    if (!searchQ) return [];

    const ghQueryStr =
      target?.kind === 'person' || isTwoWordEntityQuery(rawPrompt || query)
        ? `"${searchQ}"`
        : searchQ;
    const ghParams = new URLSearchParams({ q: ghQueryStr, per_page: '6' });
    const bskyParams = new URLSearchParams({ q: searchQ, limit: '6' });

    const [ghRes, bskyRes] = await Promise.allSettled([
      fetchJsonWithTimeout<GitHubUserSearchResponse>(
        `https://api.github.com/search/users?${ghParams.toString()}`,
        { headers: { Accept: 'application/vnd.github+json' } },
        resolveTimeoutMs(4000, ctx, 7000),
        ctx?.signal,
      ),
      fetchJsonWithTimeout<BlueskySearchResponse>(
        `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?${bskyParams.toString()}`,
        {},
        resolveTimeoutMs(3600, ctx, 6500),
        ctx?.signal,
      ),
    ]);

    if (ghRes.status === 'rejected' && bskyRes.status === 'rejected') {
      throw ghRes.reason;
    }

    const ghRecords: SearchRecord[] =
      ghRes.status === 'fulfilled'
        ? (ghRes.value.items ?? [])
            .filter((u) => u.login && u.html_url)
            .map((u) => ({
              id: `gh:search:${u.id ?? u.login}`,
              title: truncateText(
                `@${u.login!} — GitHub ${u.type || 'Account'}`,
                155,
              ),
              url: u.html_url!,
              sourceId: 'public_handles',
              sourceName: 'Handle Pivot',
              tier: 'community',
              lens,
              snippet: `Public GitHub ${u.type || 'User'} account (@${u.login!}). Inspect repositories, public commits, and org memberships.`,
              authors: [`@${u.login!}`],
              tags: ['GitHub', u.type || 'User'],
              rawEntities: [u.login!],
              metadata: {
                platform: 'github',
                handle: u.login!,
                ...(target?.kind === 'domain'
                  ? { osintExact: 1 }
                  : {}),
              },
            }))
        : [];

    const bskyRecords: SearchRecord[] =
      bskyRes.status === 'fulfilled'
        ? (bskyRes.value.actors ?? [])
            .filter((a) => a.handle)
            .map((actor) => blueskyActorToRecord(actor, lens, false))
        : [];

    return [...bskyRecords, ...ghRecords];
  }

  return [];
}
