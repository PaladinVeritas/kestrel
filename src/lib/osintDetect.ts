import type { SourceId } from '@/types/search';
import { parseQueryOperators } from '@/lib/queryOperators';

export type HandlePlatformHint =
  | 'reddit'
  | 'github'
  | 'x'
  | 'instagram'
  | 'tiktok'
  | 'linktree';

export interface OsintTarget {
  kind: 'domain' | 'handle' | 'person';
  value: string;
  asciiValue?: string;
  rawMatch: string;
  rootLabel: string;
  contextTerms?: string[];
  platformHint?: HandlePlatformHint;
}

/**
 * Returns target-critical connectors that must not be aborted early by fast-sweep timeouts.
 */
export function getPrioritySourcesForTarget(
  target: OsintTarget | null,
): SourceId[] {
  if (target?.kind === 'handle') {
    return ['free_web', 'reddit', 'public_handles'];
  }
  if (target?.kind === 'domain') {
    return ['free_web', 'domain_osint'];
  }
  return ['free_web', 'youtube', 'google_news'];
}

/**
 * Corporate, legal, FOIA, and academic registries skipped in Fast mode during
 * explicit @handle lookups (always available by switching to Thorough sweep).
 */
export const HANDLE_SKIP_SOURCE_IDS: ReadonlySet<SourceId> = new Set<SourceId>([
  'propublica',
  'sec_edgar',
  'courtlistener',
  'wiby',
  'federal_register',
  'gleif',
  'openalex',
  'crossref',
  'orcid',
  'open_library',
  'wikisource',
  'internet_archive',
]);

const NON_DOMAIN_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'svg',
  'webp',
  'ico',
  'json',
  'csv',
  'txt',
  'md',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'xml',
  'yaml',
  'yml',
  'zip',
  'tar',
  'gz',
  'rar',
  '7z',
  'mp4',
  'mov',
  'avi',
  'mkv',
  'mp3',
  'wav',
  'ogg',
  'html',
  'htm',
  'js',
  'ts',
  'tsx',
  'jsx',
  'css',
  'py',
  'exe',
  'dll',
]);

const GENERIC_SINGLE_WORDS = new Set([
  'history',
  'news',
  'osint',
  'foia',
  'cia',
  'fbi',
  'sec',
  'archive',
  'search',
  'data',
  'code',
  'crypto',
  'police',
  'fire',
  'war',
  'law',
  'book',
  'film',
  'game',
  'music',
  'world',
  'market',
  'bank',
  'cloud',
  'system',
  'network',
  'theory',
  'report',
  'study',
  'guide',
  'list',
  'free',
  'best',
  'top',
  'open',
  'public',
  'private',
  'secret',
  'dark',
  'deep',
  'bitcoin',
  'ethereum',
  'covid',
]);

const RESERVED_SOCIAL_PATHS = new Set([
  'search',
  'explore',
  'home',
  'login',
  'signup',
  'register',
  'settings',
  'topics',
  'orgs',
  'about',
  'help',
  'privacy',
  'terms',
  'intent',
  'i',
  'p',
  'reel',
  'reels',
  'stories',
  'watch',
  'status',
  'hashtag',
  'features',
  'pricing',
  'marketplace',
  'sponsors',
  'pulls',
  'issues',
  'notifications',
  'trending',
  'collections',
  'events',
  'security',
  'blog',
  'careers',
  'press',
  'developers',
  'api',
  'r',
]);

const TECHNICAL_MODEL_TOKEN_RE =
  /^(?:gpt|llama|claude|gemini|mistral|qwen|rtx|gtx|rx|cpu|gpu|ram|ssd|nvme|usb|hdmi|wifi|http|https|ipv|tls|ssl|sha|md|utf|iso|rfc|cve|cwe|mp|mkv|pdf|png|jpg|svg|css|html|php|sql|aws|gcp|k8s|v)\d+[a-z0-9_-]*$/i;

const SPECIAL_LATIN_MAP: Record<string, string> = {
  đ: 'd',
  Đ: 'D',
  ł: 'l',
  Ł: 'L',
  ß: 'ss',
  ø: 'o',
  Ø: 'O',
  æ: 'ae',
  Æ: 'Ae',
  œ: 'oe',
  Œ: 'Oe',
  þ: 'th',
  Þ: 'Th',
  ð: 'd',
  Ð: 'D',
  ı: 'i',
  İ: 'I',
};

/**
 * Folds Unicode diacritics (e.g. Bačić -> Bacic) and non-decomposing Latin characters
 * so international names match both native spelling and ASCII web indices.
 */
export function foldDiacritics(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐłŁßøØæÆœŒþÞðÐıİ]/g, (ch) => SPECIAL_LATIN_MAP[ch] ?? ch);
}

const GENERIC_ALIAS_PREFIXES = new Set([
  'instagram',
  'facebook',
  'youtube',
  'tiktok',
  'github',
  'gitlab',
  'mastodon',
  'bluesky',
  'linktree',
  'telegram',
  'reddit',
  'flickr',
  'soundcloud',
  'medium',
  'profile',
  'official',
  'photos',
  'videos',
  'channel',
  'account',
  'user',
  'home',
  'login',
]);

/**
 * Extracts a likely real-world display name from titles shaped like
 * `Petar Bačić (@petarbacic_photography) • Instagram`.
 */
export function extractRealNameAliasFromTitle(
  title: string,
  handle: string,
): string | null {
  if (!title || !handle) return null;
  const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m =
    title.match(new RegExp(`^(.{3,55}?)\\s*\\(\\s*@?${escaped}\\s*\\)`, 'i')) ??
    title.match(new RegExp(`^(.{3,55}?)\\s+@${escaped}(?:$|\\s|[•|—-])`, 'i'));
  if (!m) return null;

  const candidate = m[1].replace(/[•|—:-]+$/g, '').replace(/\s+/g, ' ').trim();
  const words = candidate.split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 4) return null;

  const foldedLowerWords = words.map((w) => foldDiacritics(w).toLowerCase());
  if (
    foldedLowerWords.some(
      (w) =>
        GENERIC_SINGLE_WORDS.has(w) ||
        GENERIC_ALIAS_PREFIXES.has(w) ||
        !/^[\p{L}'’.-]{1,24}$/u.test(w),
    )
  ) {
    return null;
  }

  return candidate;
}

/**
 * Builds a quoted exact-name OR query clause (handling diacritics and optional middle initials).
 */
export function buildNameOrClause(name: string): string {
  const clean = name.replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return '""';
  const variants = new Set<string>([clean]);
  const folded = foldDiacritics(clean);
  if (folded.toLowerCase() !== clean.toLowerCase()) {
    variants.add(folded);
  }
  const strippedInitial = clean
    .replace(/\s+\p{L}\.?(?=\s+)/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    strippedInitial &&
    strippedInitial !== clean &&
    strippedInitial.split(' ').length >= 2
  ) {
    variants.add(strippedInitial);
    const foldedStripped = foldDiacritics(strippedInitial);
    if (foldedStripped.toLowerCase() !== strippedInitial.toLowerCase()) {
      variants.add(foldedStripped);
    }
  }
  const quoted = Array.from(variants).map((v) => `"${v}"`);
  return quoted.length > 1 ? `(${quoted.join(' OR ')})` : quoted[0];
}

/**
 * Returns true iff the query (after stripping operators & surrounding quotes)
 * is a clean 2-word entity phrase (e.g. "Renato Krstičević", "Nikica Zovko", "Operation Paperclip").
 */
export function isTwoWordEntityQuery(raw: string): boolean {
  const ops = parseQueryOperators(raw);
  const cleaned = ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length !== 2) return false;
  return words.every((w) => {
    const cleanW = w.replace(/^[,;:!?()]+|[,;:!?()]+$/g, '');
    const lower = cleanW.toLowerCase();
    return (
      cleanW.length >= 2 &&
      !/^\d+$/.test(cleanW) &&
      lower !== 'and' &&
      lower !== 'or' &&
      lower !== 'not'
    );
  });
}

function extractRootLabel(domain: string): string {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length >= 3) {
    const secondLast = parts[parts.length - 2];
    if (
      parts[parts.length - 1].length === 2 &&
      ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac'].includes(secondLast)
    ) {
      return parts[parts.length - 3];
    }
    return parts[parts.length - 2];
  }
  return parts[0] ?? domain;
}

const PREFIX_NAME_RE =
  /^([\p{L}'’.-]{1,24}(?:\s+(?:\p{Lu}\.?|de|del|da|di|dos|das|van|von|der|den|la|le|el|al|bin|ibn))?\s+[\p{L}'’-]{2,24})(?:\s+(.+))?$/iu;

function parseContextWords(rest?: string): string[] {
  if (!rest) return [];
  return rest
    .split(/\s+/)
    .map((w) => w.replace(/^[,;:!?"'()]+|[,;:!?"'()]+$/g, '').trim())
    .filter((w) => w.length >= 2);
}

function isLikelyNonHandleToken(token: string): boolean {
  const lower = token.toLowerCase();
  if (/^\d+$/.test(lower)) return true;
  if (/^(?:19|20)\d\d$/.test(lower)) return true;
  if (/^covid[-_]?19$/.test(lower)) return true;
  if (TECHNICAL_MODEL_TOKEN_RE.test(lower)) return true;
  if (GENERIC_SINGLE_WORDS.has(lower)) return true;
  return false;
}

function mapPlatformDomainToHint(domain: string): HandlePlatformHint | undefined {
  if (domain === 'github.com') return 'github';
  if (domain === 'x.com' || domain === 'twitter.com') return 'x';
  if (domain === 'instagram.com') return 'instagram';
  if (domain === 'tiktok.com') return 'tiktok';
  if (domain === 'linktr.ee') return 'linktree';
  return undefined;
}

/**
 * Detects only syntax-verifiable OSINT targets: public @handles, social profile URLs,
 * domains/URLs, or explicit `person:...` prefixes (zero heuristic multi-word guessing).
 */
export function detectOsintTarget(
  prompt: string,
  opts?: { lens?: string },
): OsintTarget | null {
  const ops = parseQueryOperators(prompt);
  const trimmed = ops.cleanedPrompt;
  if (!trimmed) return null;

  // 1a. Direct social / Reddit profile URLs (checked BEFORE Rule 2 URL-domain matching)
  const redditProfileMatch = trimmed.match(
    /(?:^|\s)(https?:\/\/(?:www\.|old\.|np\.)?reddit\.com\/(?:u|user)\/([a-zA-Z0-9_-]{2,39})(?:[/?#]\S*)?)(?=$|\s|[,;!)])/i,
  );
  if (redditProfileMatch) {
    const rawMatch = redditProfileMatch[1];
    const handle = redditProfileMatch[2];
    const rest = trimmed.replace(rawMatch, ' ').trim();
    const contextTerms = parseContextWords(rest);
    return {
      kind: 'handle',
      value: handle,
      rawMatch,
      rootLabel: handle,
      platformHint: 'reddit',
      ...(contextTerms.length > 0 ? { contextTerms } : {}),
    };
  }

  const socialProfileMatch = trimmed.match(
    /(?:^|\s)(https?:\/\/(?:www\.)?(github\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|linktr\.ee)\/@?([a-zA-Z0-9._-]{2,39})(?:\/(?:[?#]\S*)?|[?#]\S*)?)(?=$|\s|[,;!)])/i,
  );
  if (socialProfileMatch) {
    const rawMatch = socialProfileMatch[1];
    const host = socialProfileMatch[2].toLowerCase();
    const handle = socialProfileMatch[3].replace(/\.+$/, '');
    if (
      handle.length >= 2 &&
      !RESERVED_SOCIAL_PATHS.has(handle.toLowerCase()) &&
      !handle.endsWith('.')
    ) {
      const rest = trimmed.replace(rawMatch, ' ').trim();
      const contextTerms = parseContextWords(rest);
      const platformHint = mapPlatformDomainToHint(host);
      return {
        kind: 'handle',
        value: handle,
        rawMatch,
        rootLabel: handle,
        ...(platformHint ? { platformHint } : {}),
        ...(contextTerms.length > 0 ? { contextTerms } : {}),
      };
    }
  }

  // 1b. Explicit handle tokens: @handle, u/handle, /u/handle, or user:handle
  const atHandleMatch =
    trimmed.match(/(?:^|\s)(@([a-zA-Z0-9][a-zA-Z0-9._-]{0,48}[a-zA-Z0-9_]))(?=$|\s|[,;:!?)])/) ??
    trimmed.match(
      /(?:^|\s)((?:\/?u\/|user:)([a-zA-Z0-9][a-zA-Z0-9._-]{0,48}[a-zA-Z0-9_]))(?=$|\s|[,;:!?)])/i,
    );

  if (atHandleMatch) {
    const rawMatch = atHandleMatch[1];
    const handle = atHandleMatch[2].replace(/^@/, '');
    if (handle && !handle.includes('..')) {
      const rest = trimmed.replace(rawMatch, ' ').trim();
      const contextTerms = parseContextWords(rest);
      const isRedditPrefix = /^\/?u\//i.test(rawMatch);
      return {
        kind: 'handle',
        value: handle,
        rawMatch,
        rootLabel: handle,
        ...(isRedditPrefix ? { platformHint: 'reddit' as const } : {}),
        ...(contextTerms.length > 0 ? { contextTerms } : {}),
      };
    }
  }

  // 1c. Plain single-token handle containing both '_' and '.' (invalid in DNS hostnames, e.g. petar_bacic.1)
  if (
    !/\s/.test(trimmed) &&
    trimmed.includes('_') &&
    trimmed.includes('.') &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,48}[a-zA-Z0-9_]$/.test(trimmed) &&
    !trimmed.includes('..')
  ) {
    return {
      kind: 'handle',
      value: trimmed,
      rawMatch: trimmed,
      rootLabel: trimmed,
    };
  }

  // 2. Full URL domain: https://sub.example.com/path
  const urlMatch = trimmed.match(/https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?/i);
  if (urlMatch) {
    const cleaned = urlMatch[1].toLowerCase().replace(/^www\./, '');
    const tld = cleaned.split('.').pop() ?? '';
    if (!NON_DOMAIN_EXTENSIONS.has(tld) && /[a-z]/i.test(tld)) {
      return {
        kind: 'domain',
        value: cleaned,
        rawMatch: urlMatch[0],
        rootLabel: extractRootLabel(cleaned),
      };
    }
  }

  // 3. Bare domain token: example.com, sub.domain.org
  const domainRegex = /(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,14})(?=$|[\s/?#,;:!)])/gi;
  for (const match of trimmed.matchAll(domainRegex)) {
    const rawCandidate = match[1];
    const cleaned = rawCandidate.toLowerCase().replace(/^www\./, '');
    const tld = cleaned.split('.').pop() ?? '';
    if (NON_DOMAIN_EXTENSIONS.has(tld)) continue;
    if (!/[a-z]/i.test(tld)) continue;
    if (cleaned.length < 4) continue;
    return {
      kind: 'domain',
      value: cleaned,
      rawMatch: rawCandidate,
      rootLabel: extractRootLabel(cleaned),
    };
  }

  // 4. Explicit person prefix: person:Petar Bačić photography Neum
  const prefixMatch = trimmed.match(/^(?:person|people):\s*(.+)$/i);
  if (prefixMatch) {
    const body = prefixMatch[1].trim();
    const quotedPrefix = body.match(/^"([^"]{3,60})"(?:\s+(.+))?$/);
    if (quotedPrefix) {
      const words = quotedPrefix[1].trim().split(/\s+/);
      if (
        words.length >= 2 &&
        words.length <= 4 &&
        words.every((w) => /^[\p{L}'’.-]+$/u.test(w))
      ) {
        const cleanInside = quotedPrefix[1].trim();
        const folded = foldDiacritics(cleanInside);
        const ctx = parseContextWords(quotedPrefix[2]);
        return {
          kind: 'person',
          value: cleanInside,
          ...(folded.toLowerCase() !== cleanInside.toLowerCase()
            ? { asciiValue: folded }
            : {}),
          rawMatch: trimmed,
          rootLabel: folded,
          ...(ctx.length > 0 ? { contextTerms: ctx } : {}),
        };
      }
    }
    const multiWordMatch = body.match(PREFIX_NAME_RE);
    if (multiWordMatch) {
      const name = multiWordMatch[1].trim();
      const folded = foldDiacritics(name);
      const ctx = parseContextWords(multiWordMatch[2]);
      return {
        kind: 'person',
        value: name,
        ...(folded.toLowerCase() !== name.toLowerCase() ? { asciiValue: folded } : {}),
        rawMatch: trimmed,
        rootLabel: folded,
        ...(ctx.length > 0 ? { contextTerms: ctx } : {}),
      };
    }
  }

  // 5. Plain single-token usernames (no spaces or dots):
  // - In OSINT lens: any single handle-valid token that isn't a generic topic/tech word
  // - In All/other lenses: single tokens strongly shaped like usernames (_ or letters+digits, >= 5 chars)
  if (!/\s/.test(trimmed) && /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,38}$/.test(trimmed)) {
    if (!isLikelyNonHandleToken(trimmed)) {
      const hasUnderscore = trimmed.includes('_');
      const hasLettersAndDigits = /[a-zA-Z]/.test(trimmed) && /\d/.test(trimmed);
      if (
        opts?.lens === 'osint' ||
        hasUnderscore ||
        (hasLettersAndDigits && trimmed.length >= 5)
      ) {
        return {
          kind: 'handle',
          value: trimmed,
          rawMatch: trimmed,
          rootLabel: trimmed,
        };
      }
    }
  }

  return null;
}

export interface LinkedSocialUrl {
  platform: string;
  url: string;
  handle?: string;
}

const REJECTED_SOCIAL_SEGMENTS = new Set([
  'sharer',
  'sharer.php',
  'share',
  'login',
  'dialog',
  'p',
  'reel',
  'reels',
  'explore',
  'intent',
  'watch',
  'results',
  'redirect',
  'hashtag',
  'search',
  'home',
  'about',
  'privacy',
  'terms',
  'pages',
  'groups',
  'events',
  'stories',
  'status',
  'feed',
  'channel',
  'c',
  'user',
  'in',
  'profile',
  'photos',
]);

function normalizeHandleCandidate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^@/, '').replace(/\/+$/, '');
  if (
    !cleaned ||
    cleaned.length < 2 ||
    cleaned.length > 64 ||
    REJECTED_SOCIAL_SEGMENTS.has(cleaned.toLowerCase()) ||
    !/^[a-zA-Z0-9._-]+$/.test(cleaned)
  ) {
    return undefined;
  }
  return cleaned;
}

/**
 * Extracts normalized, public social profile URLs & handles embedded in snippets
 * or descriptions (e.g. YouTube video descriptions linking Facebook/Instagram/X).
 */
export function extractLinkedSocialUrls(text: string): LinkedSocialUrl[] {
  if (!text) return [];
  const urlMatches = text.match(/https?:\/\/[^\s<>"'`]+/gi);
  if (!urlMatches) return [];

  const seenUrls = new Set<string>();
  const results: LinkedSocialUrl[] = [];

  for (const rawCandidate of urlMatches) {
    const cleaned = rawCandidate.replace(/[.,;:)[\]"']+$/g, '');
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      continue;
    }

    const host = parsed.hostname.toLowerCase().replace(/^(?:www\.|m\.|mobile\.)+/, '');
    const pathLower = parsed.pathname.toLowerCase();

    if (
      /^\/(?:sharer|share|login|dialog|pages\/create|p\/|reel\/|reels\/|explore|intent|watch|results|redirect|hashtag|search|home|about|privacy|terms)(?:\/|$|\.)/i.test(
        pathLower,
      )
    ) {
      continue;
    }

    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) continue;

    let platform = '';
    let handle: string | undefined;

    if (host === 'facebook.com' || host === 'fb.com') {
      platform = 'Facebook';
      if (segments[0].toLowerCase() === 'profile.php') {
        handle = parsed.searchParams.get('id')?.trim() || undefined;
      } else if (
        segments[0].toLowerCase() === 'people' &&
        segments.length >= 2
      ) {
        handle = normalizeHandleCandidate(segments[1]);
      } else {
        handle = normalizeHandleCandidate(segments[0]);
      }
    } else if (host === 'instagram.com') {
      platform = 'Instagram';
      handle = normalizeHandleCandidate(segments[0]);
    } else if (host === 'x.com' || host === 'twitter.com') {
      platform = 'X / Twitter';
      handle = normalizeHandleCandidate(segments[0]);
    } else if (host === 'tiktok.com') {
      platform = 'TikTok';
      if (segments[0].startsWith('@')) {
        handle = normalizeHandleCandidate(segments[0]);
      }
    } else if (host === 'youtube.com') {
      if (segments[0].startsWith('@')) {
        platform = 'YouTube';
        handle = normalizeHandleCandidate(segments[0]);
      } else if (
        ['channel', 'c', 'user'].includes(segments[0].toLowerCase()) &&
        segments.length >= 2
      ) {
        platform = 'YouTube';
        if (segments[0].toLowerCase() !== 'channel') {
          handle = normalizeHandleCandidate(segments[1]);
        }
      }
    } else if (host === 'linkedin.com') {
      if (segments[0].toLowerCase() === 'in' && segments.length >= 2) {
        platform = 'LinkedIn';
        handle = normalizeHandleCandidate(segments[1]);
      }
    } else if (host === 'linktr.ee') {
      platform = 'Linktree';
      handle = normalizeHandleCandidate(segments[0]);
    } else if (host === 't.me') {
      platform = 'Telegram';
      const seg = segments[0].toLowerCase() === 's' ? segments[1] : segments[0];
      handle = normalizeHandleCandidate(seg);
    } else if (host === 'github.com') {
      platform = 'GitHub';
      handle = normalizeHandleCandidate(segments[0]);
    } else if (host === 'bsky.app') {
      if (segments[0].toLowerCase() === 'profile' && segments.length >= 2) {
        platform = 'Bluesky';
        handle = normalizeHandleCandidate(segments[1]);
      }
    } else if (host === 'behance.net') {
      platform = 'Behance';
      handle = normalizeHandleCandidate(segments[0]);
    } else if (host === 'flickr.com') {
      if (segments[0].toLowerCase() === 'photos' && segments.length >= 2) {
        platform = 'Flickr';
        handle = normalizeHandleCandidate(segments[1]);
      }
    } else if (host === 'soundcloud.com') {
      platform = 'SoundCloud';
      handle = normalizeHandleCandidate(segments[0]);
    }

    if (!platform) continue;

    // Require either an identified profile handle or an explicit profile path (e.g. youtube /channel/UC...)
    if (!handle && !/^\/(?:channel\/|profile\.php)/i.test(parsed.pathname + parsed.search)) {
      continue;
    }

    parsed.protocol = 'https:';
    const normalizedUrl = parsed.toString().replace(/\/+$/, '');
    const dedupKey = normalizedUrl.toLowerCase();
    if (seenUrls.has(dedupKey)) continue;
    seenUrls.add(dedupKey);

    results.push({
      platform,
      url: normalizedUrl,
      ...(handle ? { handle } : {}),
    });
  }

  return results;
}
