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
import {
  formatCompactCount,
  searchBrowserDirectHandles,
} from './publicHandlesBrowser';

// Only platforms with stable, keyless JSON APIs are queried here. Scrape-only
// platforms (X, Instagram, TikTok, Telegram, Linktree, Medium, ...) are offered
// as Deep Vault launchers instead (see deepLinks.ts), since their HTML changes
// too often to maintain parsers for.
interface KeybaseProof {
  proof_type?: string;
  nametag?: string;
  service_url?: string;
  human_url?: string;
}

interface KeybaseResponse {
  status?: { code?: number; name?: string };
  them?: Array<{
    id?: string;
    basics?: {
      username?: string;
      ctime?: number;
    };
    profile?: {
      full_name?: string | null;
      location?: string | null;
      bio?: string | null;
    };
    proofs_summary?: {
      all?: KeybaseProof[];
    };
  }>;
}

interface MastodonSearchResponse {
  accounts?: Array<{
    id?: string;
    username?: string;
    acct?: string;
    display_name?: string;
    note?: string;
    url?: string;
    followers_count?: number;
    statuses_count?: number;
    created_at?: string;
    fields?: Array<{ name?: string; value?: string; verified_at?: string | null }>;
  }>;
}

interface GitLabUserItem {
  id?: number;
  username?: string;
  name?: string;
  web_url?: string;
  state?: string;
}

type MastodonAccount = NonNullable<MastodonSearchResponse['accounts']>[number];

function mastodonAccountToRecord(
  acc: MastodonAccount,
  lens: SearchLens,
  opts: { osintExact?: number } = {},
): SearchRecord | null {
  if (!acc.url || !acc.username) return null;
  const dName = stripHtml(acc.display_name ?? '');
  const handleAcct = acc.acct || acc.username;
  const verifiedLinks = (acc.fields ?? [])
    .filter((f) => f.verified_at && f.value)
    .map((f) => `${stripHtml(f.name)}: ${stripHtml(f.value)}`);
  const bio = stripHtml(acc.note ?? '');
  const osintExact = opts.osintExact;
  const isExact = osintExact !== undefined;

  return {
    id: `masto:${isExact ? '' : 'search:'}${acc.id || acc.url}`,
    title: truncateText(
      `${dName ? `${dName} (@${handleAcct})` : `@${handleAcct}`} — Mastodon Profile`,
      155,
    ),
    url: acc.url,
    sourceId: 'public_handles',
    sourceName: 'Handle Pivot',
    tier: 'community',
    lens,
    date: cleanDateString(acc.created_at),
    snippet: truncateText(
      [
        `Mastodon (@${handleAcct})`,
        acc.followers_count != null
          ? `${formatCompactCount(acc.followers_count)} followers`
          : null,
        acc.statuses_count != null ? `${acc.statuses_count} posts` : null,
        verifiedLinks.length > 0
          ? `Verified: ${verifiedLinks.slice(0, 2).join(', ')}`
          : null,
        bio ? `Bio: ${bio}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      340,
    ),
    authors: [`@${handleAcct}`],
    tags: isExact
      ? ['Mastodon', 'Fediverse']
      : ['Mastodon', 'Fediverse', 'Social Profile'],
    rawEntities: [acc.username, ...(dName ? [dName] : [])],
    metadata: {
      handle: acc.username,
      platform: 'mastodon',
      ...(osintExact !== undefined
        ? { osintExact, ...(dName ? { discoveredName: dName } : {}) }
        : { discoveredHandles: acc.username }),
    },
  };
}

export async function searchPublicHandles(
  query: string,
  lens: SearchLens,
  rawPrompt: string,
  ctx?: ConnectorRunContext,
  opts?: { skipBrowserDirect?: boolean },
): Promise<{ records: SearchRecord[]; skippedReason?: string }> {
  const target = detectOsintTarget(rawPrompt, { lens });
  const timeoutMs = resolveTimeoutMs(3600, ctx, 6000);
  const skipBrowserDirect = Boolean(opts?.skipBrowserDirect);

  if (target?.kind === 'handle') {
    const handle = target.value;
    const hLower = handle.toLowerCase();
    const records: SearchRecord[] = [];

    const [browserDirectRes, kbRes, mastoRes, glRes] = await Promise.allSettled([
      skipBrowserDirect
        ? Promise.resolve([])
        : searchBrowserDirectHandles(query, lens, rawPrompt, ctx),
      fetchJsonWithTimeout<KeybaseResponse>(
        `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(handle)}`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<MastodonSearchResponse>(
        `https://mastodon.social/api/v2/search?q=${encodeURIComponent(handle)}&type=accounts&limit=4`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
      fetchJsonWithTimeout<GitLabUserItem[]>(
        `https://gitlab.com/api/v4/users?username=${encodeURIComponent(handle)}`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
    ]);

    if (browserDirectRes.status === 'fulfilled' && browserDirectRes.value.length > 0) {
      records.push(...browserDirectRes.value);
    }

    // 1. Keybase
    if (kbRes.status === 'fulfilled') {
      const them = kbRes.value?.them?.[0];
      const uname = them?.basics?.username;
      if (uname) {
        const proofs = (them.proofs_summary?.all ?? [])
          .filter((p) => p.proof_type && p.nametag)
          .map((p) => `${p.proof_type}:${p.nametag}`);
        const createdIso =
          typeof them.basics?.ctime === 'number' && them.basics.ctime > 0
            ? new Date(them.basics.ctime * 1000).toISOString().slice(0, 10)
            : undefined;
        const fullName = them.profile?.full_name?.trim();
        const snippetParts = [
          'Keybase Cryptographic Identity',
          fullName ? `Name: ${fullName}` : null,
          them.profile?.location?.trim()
            ? `Location: ${them.profile.location.trim()}`
            : null,
          proofs.length
            ? `Verified proofs: ${proofs.slice(0, 6).join(', ')}`
            : 'No external identity proofs linked',
          them.profile?.bio?.trim() ? `Bio: ${them.profile.bio.trim()}` : null,
        ].filter(Boolean);

        records.push({
          id: `kb:${uname}`,
          title: truncateText(
            `${fullName || `@${uname}`} — Keybase Verified Proofs`,
            155,
          ),
          url: `https://keybase.io/${encodeURIComponent(uname)}`,
          sourceId: 'public_handles',
          sourceName: 'Handle Pivot',
          tier: 'community',
          lens,
          date: createdIso,
          snippet: truncateText(snippetParts.join(' · '), 340),
          authors: [`@${uname}`],
          tags: [
            'Keybase',
            ...(proofs.length ? [`${proofs.length} Verified Proofs`] : []),
          ],
          rawEntities: [
            uname,
            ...(fullName ? [fullName] : []),
            ...proofs.slice(0, 4),
          ],
          metadata: {
            osintExact: 1,
            handle: uname,
            platform: 'keybase',
            ...(fullName ? { discoveredName: fullName } : {}),
          },
        });
      }
    }

    // 2. Mastodon / Fediverse
    if (mastoRes.status === 'fulfilled') {
      const exactAccounts = (mastoRes.value?.accounts ?? [])
        .filter((acc) => acc.username?.toLowerCase() === hLower && acc.url)
        .sort((a, b) => (b.followers_count ?? 0) - (a.followers_count ?? 0))
        .slice(0, 2);
      for (const acc of exactAccounts) {
        const rec = mastodonAccountToRecord(acc, lens, {
          osintExact: exactAccounts.length === 1 ? 1 : 2,
        });
        if (rec) records.push(rec);
      }
    }

    // 3. GitLab
    if (glRes.status === 'fulfilled' && Array.isArray(glRes.value)) {
      const exactGl = glRes.value.find(
        (u) => u.username?.toLowerCase() === hLower && u.web_url,
      );
      if (exactGl) {
        const dName = exactGl.name?.trim();
        records.push({
          id: `gl:user:${exactGl.username}`,
          title: truncateText(
            `${dName ? `${dName} (@${exactGl.username})` : `@${exactGl.username}`} — GitLab Public Profile`,
            155,
          ),
          url: exactGl.web_url!,
          sourceId: 'public_handles',
          sourceName: 'Handle Pivot',
          tier: 'community',
          lens,
          snippet: truncateText(
            [
              `GitLab public account (@${exactGl.username})`,
              exactGl.state ? `Status: ${exactGl.state}` : null,
            ]
              .filter(Boolean)
              .join(' · '),
            340,
          ),
          authors: [`@${exactGl.username}`],
          tags: ['GitLab', 'Developer'],
          rawEntities: [exactGl.username!, ...(dName ? [dName] : [])],
          metadata: {
            osintExact: 1,
            handle: exactGl.username!,
            platform: 'gitlab',
            ...(dName ? { discoveredName: dName } : {}),
          },
        });
      }
    }

    return { records };
  }

  // Mode B: No explicit @handle, GitHub/Bluesky + server-side Mastodon account search in OSINT lens
  if (lens === 'osint') {
    const searchQ =
      target?.kind === 'domain'
        ? target.rootLabel
        : target?.kind === 'person'
          ? target.asciiValue || target.value
          : foldDiacritics(query.replace(/"/g, '').trim());

    const browserPromise = skipBrowserDirect
      ? Promise.resolve([] as SearchRecord[])
      : searchBrowserDirectHandles(query, lens, rawPrompt, ctx);

    const runMastodonSearch =
      (target?.kind === 'person' || isTwoWordEntityQuery(rawPrompt || query)) &&
      Boolean(searchQ);
    const mastodonPromise = runMastodonSearch
      ? fetchJsonWithTimeout<MastodonSearchResponse>(
          `https://mastodon.social/api/v2/search?q=${encodeURIComponent(searchQ)}&type=accounts&limit=5`,
          {},
          resolveTimeoutMs(3200, ctx, 5500),
          ctx?.signal,
        )
      : Promise.resolve({ accounts: [] } as MastodonSearchResponse);

    const [browserSettled, mastoSettled] = await Promise.allSettled([
      browserPromise,
      mastodonPromise,
    ]);

    const browserRecs =
      browserSettled.status === 'fulfilled' ? browserSettled.value : [];
    const mastoRecs: SearchRecord[] = [];
    if (mastoSettled.status === 'fulfilled') {
      for (const acc of mastoSettled.value.accounts ?? []) {
        const rec = mastodonAccountToRecord(acc, lens);
        if (rec) mastoRecs.push(rec);
      }
    }

    return { records: [...browserRecs, ...mastoRecs] };
  }

  return {
    records: [],
    skippedReason: 'Add @handle or use OSINT mode',
  };
}
