import { SearchLens, SearchRecord } from '@/types/search';
import {
  detectOsintTarget,
  extractLinkedSocialUrls,
  foldDiacritics,
  isTwoWordEntityQuery,
  LinkedSocialUrl,
  OsintTarget,
} from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import {
  composeAbortSignal,
  upstreamFetch,
  ConnectorRunContext,
  isAbortError,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
  escapeRegExp,
} from './http';

interface YtBrowseEndpoint {
  browseId?: string;
  canonicalBaseUrl?: string;
}

interface YtRun {
  text?: string;
  navigationEndpoint?: {
    browseEndpoint?: YtBrowseEndpoint;
    commandMetadata?: {
      webCommandMetadata?: {
        url?: string;
      };
    };
  };
}

interface YtVideoRenderer {
  videoId?: string;
  title?: { runs?: YtRun[] };
  ownerText?: { runs?: YtRun[] };
  publishedTimeText?: { simpleText?: string };
  lengthText?: { simpleText?: string };
  shortViewCountText?: { simpleText?: string };
  detailedMetadataSnippets?: Array<{
    snippetText?: { runs?: YtRun[] };
  }>;
}

interface YtChannelRenderer {
  channelId?: string;
  title?: { simpleText?: string; runs?: YtRun[] };
  descriptionSnippet?: { runs?: YtRun[] };
  subscriberCountText?: { simpleText?: string };
  videoCountText?: { simpleText?: string };
  navigationEndpoint?: {
    browseEndpoint?: YtBrowseEndpoint;
  };
}

interface YtLockupViewModel {
  contentId?: string;
  contentType?: string;
  metadata?: {
    lockupMetadataViewModel?: {
      title?: { content?: string };
      image?: {
        decoratedAvatarViewModel?: {
          a11yLabel?: string;
          rendererContext?: {
            commandContext?: {
              onTap?: {
                innertubeCommand?: {
                  browseEndpoint?: YtBrowseEndpoint;
                  commandMetadata?: {
                    webCommandMetadata?: {
                      url?: string;
                    };
                  };
                };
              };
            };
          };
        };
      };
      metadata?: {
        contentMetadataViewModel?: {
          metadataRows?: Array<{
            metadataParts?: Array<{
              text?: { content?: string };
            }>;
          }>;
        };
      };
    };
  };
  contentImage?: {
    thumbnailViewModel?: {
      overlays?: Array<{
        thumbnailOverlayBadgeViewModel?: {
          thumbnailBadges?: Array<{
            thumbnailBadgeViewModel?: {
              text?: string;
            };
          }>;
        };
      }>;
    };
  };
}

interface ParsedYtCandidate {
  kind: 'video' | 'channel';
  record: SearchRecord;
  rawDesc: string;
  channelName: string;
  channelUrl?: string;
  channelHandle?: string;
  fromQuotedSearch: boolean;
  linkedSocials: LinkedSocialUrl[];
}

function readRuns(runs?: YtRun[]): string {
  if (!Array.isArray(runs)) return '';
  return runs.map((r) => r.text || '').join('').trim();
}

export function extractYtInitialData(html: string): unknown | null {
  const markerIdx = html.indexOf('var ytInitialData =');
  if (markerIdx !== -1) {
    const braceStart = html.indexOf('{', markerIdx);
    if (braceStart !== -1) {
      const endMarker = html.indexOf(';</script>', braceStart);
      if (endMarker !== -1) {
        try {
          return JSON.parse(html.slice(braceStart, endMarker));
        } catch {
          // Fall through to regex fallback if semicolon formatting differs
        }
      }
    }
  }

  const match = html.match(
    /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/,
  );
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function extractChannelHandleFromUrl(canonicalPath?: string): string | undefined {
  if (!canonicalPath) return undefined;
  const m = canonicalPath.match(/\/@([a-zA-Z0-9._-]{2,64})/);
  return m ? m[1] : undefined;
}

function normalizeYtChannelUrl(rawPath?: string): string | undefined {
  if (!rawPath) return undefined;
  const clean = rawPath.trim();
  if (!clean) return undefined;
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://www.youtube.com${clean.startsWith('/') ? '' : '/'}${clean}`;
}

function normalizeMatchText(text: string): string {
  return foldDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildTargetMatcher(
  target: OsintTarget | null,
  twoWordEntity?: string,
): (text: string) => boolean {
  if (target?.kind === 'handle') {
    const folded = foldDiacritics(target.value).trim().toLowerCase();
    const parts = folded.split(/[._-]+/).filter(Boolean);
    const pattern =
      parts.length > 1 ? parts.map(escapeRegExp).join('[._-]?') : escapeRegExp(folded);
    const re = new RegExp(`(?:^|[^a-z0-9])${pattern}(?:$|[^a-z0-9])`, 'i');
    return (text: string) => Boolean(text && re.test(foldDiacritics(text)));
  }

  const phraseSource =
    target?.kind === 'person' ? target.value : twoWordEntity || '';
  if (phraseSource) {
    const rawTokens = normalizeMatchText(phraseSource).split(' ').filter(Boolean);
    const requiredTokens = rawTokens.filter((tok, idx) => {
      const isMiddle = idx > 0 && idx < rawTokens.length - 1;
      return !isMiddle && tok.length >= 2;
    });
    const tokens =
      requiredTokens.length >= 2
        ? requiredTokens
        : rawTokens.filter((t) => t.length >= 2);
    const compactName = tokens.join('');
    return (text: string) => {
      if (!text || tokens.length === 0) return false;
      const norm = normalizeMatchText(text);
      if (
        tokens.every((t) =>
          new RegExp(`(?:^|\\s)${escapeRegExp(t)}(?:$|\\s)`).test(norm),
        )
      ) {
        return true;
      }
      if (compactName.length >= 6 && norm.replace(/\s+/g, '').includes(compactName)) {
        return true;
      }
      return false;
    };
  }

  if (target?.kind === 'domain') {
    const root = target.rootLabel.toLowerCase();
    return (text: string) => text.toLowerCase().includes(root);
  }

  return () => false;
}

function buildVideoCandidate(opts: {
  videoId: string;
  title: string;
  channel: string;
  channelPath?: string;
  published?: string;
  duration?: string;
  views?: string;
  desc: string;
  lens: SearchLens;
  fromQuotedSearch: boolean;
}): ParsedYtCandidate {
  const {
    videoId,
    title,
    channel,
    channelPath,
    published,
    duration,
    views,
    desc,
    lens,
    fromQuotedSearch,
  } = opts;

  const channelUrl = normalizeYtChannelUrl(channelPath);
  const channelHandle = extractChannelHandleFromUrl(channelPath);
  const linkedSocials = extractLinkedSocialUrls(desc);

  const metaSummary = [
    channel ? `Channel: ${channel}${channelHandle ? ` (@${channelHandle})` : ''}` : null,
    views || null,
    duration ? `Length: ${duration}` : null,
    published || null,
  ]
    .filter(Boolean)
    .join(' · ');

  const snippet = truncateText(
    desc ? `${desc} (${metaSummary})` : metaSummary || 'YouTube video investigation.',
    340,
  );

  const tags = Array.from(
    new Set([
      ...(channel ? [channel] : []),
      ...(channelHandle ? [`@${channelHandle}`] : []),
      ...(views ? [views] : []),
      ...(duration ? [duration] : []),
      ...linkedSocials.map((s) => `Linked: ${s.platform}`),
    ]),
  );

  const rawEntities = Array.from(
    new Set([
      ...(channel ? [channel] : []),
      ...(channelHandle ? [`@${channelHandle}`] : []),
      ...linkedSocials.flatMap((s) => [s.url, ...(s.handle ? [`@${s.handle}`] : [])]),
    ]),
  );

  const record: SearchRecord = {
    id: `yt:${videoId}`,
    title: truncateText(title, 155),
    url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    sourceId: 'youtube',
    sourceName: 'YouTube',
    tier: 'open_web',
    lens,
    date: published,
    snippet,
    authors: channel ? [channel] : [],
    tags,
    rawEntities,
    metadata: {
      videoId,
      ...(channel ? { channel } : {}),
      ...(channelUrl ? { channelUrl } : {}),
      ...(channelHandle ? { channelHandle } : {}),
      ...(views ? { views } : {}),
      ...(duration ? { duration } : {}),
      ...(linkedSocials.length > 0
        ? { linkedSocials: linkedSocials.map((s) => `${s.platform}:${s.url}`).join(' | ') }
        : {}),
    },
  };

  return {
    kind: 'video',
    record,
    rawDesc: desc,
    channelName: channel,
    channelUrl,
    channelHandle,
    fromQuotedSearch,
    linkedSocials,
  };
}

function parseLockupCandidate(
  l: YtLockupViewModel,
  lens: SearchLens,
  fromQuotedSearch: boolean,
): ParsedYtCandidate | null {
  const videoId = l.contentId?.trim();
  if (
    !videoId ||
    !/^[a-zA-Z0-9_-]{8,16}$/.test(videoId) ||
    (l.contentType && l.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO')
  ) {
    return null;
  }

  const meta = l.metadata?.lockupMetadataViewModel;
  const title = stripHtml(meta?.title?.content ?? '');
  if (!title) return null;

  const avatar = meta?.image?.decoratedAvatarViewModel;
  const rawA11y = avatar?.a11yLabel?.trim() || '';
  let channel = rawA11y.replace(/^Go to channel\s+/i, '').trim();

  const onTapCmd = avatar?.rendererContext?.commandContext?.onTap?.innertubeCommand;
  const channelPath =
    onTapCmd?.browseEndpoint?.canonicalBaseUrl ||
    onTapCmd?.commandMetadata?.webCommandMetadata?.url;

  const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
  let views = '';
  let published = '';
  const descParts: string[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const parts = (rows[i].metadataParts ?? [])
      .map((p) => p.text?.content?.trim() || '')
      .filter(Boolean);
    if (parts.length === 0) continue;
    const joined = parts.join(' · ');

    const isMetricRow = parts.some((p) =>
      /(?:\bviews?\b|\bago\b|\bstreamed\b|\bwatching\b|^\d+(?:[.,]\d+)?[KMB]?$)/i.test(
        p,
      ),
    );
    if (isMetricRow) {
      for (const p of parts) {
        if (!published && /\b(?:ago|streamed)\b/i.test(p)) {
          published = p;
        } else if (!views && /\bviews?\b|^\d+(?:[.,]\d+)?[KMB]?$/i.test(p)) {
          views = p;
        }
      }
      continue;
    }

    if (
      !channel &&
      i === 0 &&
      parts.length === 1 &&
      joined.length <= 60 &&
      !/https?:\/\//i.test(joined)
    ) {
      channel = stripHtml(joined);
      continue;
    }

    descParts.push(stripHtml(joined));
  }

  let duration = '';
  for (const ov of l.contentImage?.thumbnailViewModel?.overlays ?? []) {
    const badge =
      ov.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]
        ?.thumbnailBadgeViewModel?.text;
    if (badge && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(badge.trim())) {
      duration = badge.trim();
      break;
    }
  }

  return buildVideoCandidate({
    videoId,
    title,
    channel,
    channelPath,
    published: published || undefined,
    duration: duration || undefined,
    views: views || undefined,
    desc: descParts.join(' '),
    lens,
    fromQuotedSearch,
  });
}

function parseChannelCandidate(
  c: YtChannelRenderer,
  lens: SearchLens,
  fromQuotedSearch: boolean,
): ParsedYtCandidate | null {
  const channelId = c.channelId?.trim();
  const rawTitle = c.title?.simpleText || readRuns(c.title?.runs);
  const title = stripHtml(rawTitle);
  const canonicalPath = c.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl;
  const channelUrl =
    normalizeYtChannelUrl(canonicalPath) ||
    (channelId ? `https://www.youtube.com/channel/${encodeURIComponent(channelId)}` : undefined);

  if (!title || !channelUrl) return null;

  const channelHandle =
    extractChannelHandleFromUrl(canonicalPath) ||
    (c.subscriberCountText?.simpleText?.trim().startsWith('@')
      ? c.subscriberCountText.simpleText.trim().slice(1)
      : undefined);

  const desc = stripHtml(readRuns(c.descriptionSnippet?.runs));
  const subs = c.subscriberCountText?.simpleText?.trim();
  const vids = c.videoCountText?.simpleText?.trim();
  const linkedSocials = extractLinkedSocialUrls(desc);

  const snippetParts = [
    channelHandle ? `YouTube Channel @${channelHandle}` : 'YouTube Channel',
    subs && !subs.startsWith('@') ? subs : null,
    vids && vids !== subs ? vids : null,
    desc || null,
  ].filter(Boolean);

  const record: SearchRecord = {
    id: `yt:ch:${channelId || channelHandle || title}`,
    title: truncateText(
      `${title}${channelHandle ? ` (@${channelHandle})` : ''} — YouTube Channel`,
      155,
    ),
    url: channelUrl,
    sourceId: 'youtube',
    sourceName: 'YouTube',
    tier: 'community',
    lens,
    snippet: truncateText(snippetParts.join(' · '), 340),
    authors: [title],
    tags: Array.from(
      new Set([
        'YouTube Channel',
        'Social Profile',
        ...(channelHandle ? [`@${channelHandle}`] : []),
        ...linkedSocials.map((s) => `Linked: ${s.platform}`),
      ]),
    ),
    rawEntities: Array.from(
      new Set([
        title,
        ...(channelHandle ? [`@${channelHandle}`] : []),
        ...linkedSocials.flatMap((s) => [s.url, ...(s.handle ? [`@${s.handle}`] : [])]),
      ]),
    ),
    metadata: {
      platform: 'youtube',
      ...(channelId ? { channelId } : {}),
      channel: title,
      channelUrl,
      ...(channelHandle ? { channelHandle } : {}),
      ...(linkedSocials.length > 0
        ? { linkedSocials: linkedSocials.map((s) => `${s.platform}:${s.url}`).join(' | ') }
        : {}),
    },
  };

  return {
    kind: 'channel',
    record,
    rawDesc: desc,
    channelName: title,
    channelUrl,
    channelHandle,
    fromQuotedSearch,
    linkedSocials,
  };
}

async function fetchYouTubeSearch(
  searchQuery: string,
  lens: SearchLens,
  fromQuotedSearch: boolean,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): Promise<ParsedYtCandidate[]> {
  const { signal, cleanup } = composeAbortSignal(timeoutMs, parentSignal);
  try {
    const maxAttempts = timeoutMs >= 3500 ? 2 : 1;
    let html = '';

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const res = await upstreamFetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            signal,
            cache: 'no-store',
          },
        );

        if (!res.ok) {
          if (
            attempt + 1 < maxAttempts &&
            (res.status === 502 || res.status === 503 || res.status === 504) &&
            !signal.aborted
          ) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          throw new Error(`YouTube HTTP ${res.status}`);
        }

        html = await res.text();
        break;
      } catch (err) {
        if (
          attempt + 1 < maxAttempts &&
          !isAbortError(err) &&
          !signal.aborted
        ) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    const initialData = extractYtInitialData(html) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: YtVideoRenderer;
                    lockupViewModel?: YtLockupViewModel;
                    channelRenderer?: YtChannelRenderer;
                  }>;
                };
              }>;
            };
          };
        };
      };
    } | null;

    if (!initialData) return [];

    const sections =
      initialData.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents ?? [];

    const candidates: ParsedYtCandidate[] = [];
    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        if (item.channelRenderer) {
          const chCand = parseChannelCandidate(
            item.channelRenderer,
            lens,
            fromQuotedSearch,
          );
          if (chCand) candidates.push(chCand);
        } else if (item.videoRenderer?.videoId) {
          const v = item.videoRenderer;
          const title = stripHtml(readRuns(v.title?.runs));
          if (!title) continue;
          const ownerRun = v.ownerText?.runs?.[0];
          const channel = stripHtml(readRuns(v.ownerText?.runs));
          const channelPath =
            ownerRun?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ||
            ownerRun?.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url;
          const desc = (v.detailedMetadataSnippets ?? [])
            .map((s) => stripHtml(readRuns(s.snippetText?.runs)))
            .filter(Boolean)
            .join(' ');

          candidates.push(
            buildVideoCandidate({
              videoId: v.videoId!,
              title,
              channel,
              channelPath,
              published: v.publishedTimeText?.simpleText?.trim(),
              duration: v.lengthText?.simpleText?.trim(),
              views: v.shortViewCountText?.simpleText?.trim(),
              desc,
              lens,
              fromQuotedSearch,
            }),
          );
        } else if (item.lockupViewModel) {
          const lockupCand = parseLockupCandidate(
            item.lockupViewModel,
            lens,
            fromQuotedSearch,
          );
          if (lockupCand) candidates.push(lockupCand);
        }

        if (candidates.length >= 15) break;
      }
      if (candidates.length >= 15) break;
    }

    return candidates;
  } finally {
    cleanup();
  }
}

export async function searchYouTube(
  query: string,
  lens: SearchLens,
  ctx?: ConnectorRunContext,
  rawPrompt?: string,
): Promise<SearchRecord[]> {
  const clean = query.trim();
  if (!clean) return [];

  const timeoutMs = resolveTimeoutMs(5200, ctx, 8500);
  const effectivePrompt = rawPrompt?.trim() || clean;
  const target = detectOsintTarget(effectivePrompt, { lens });
  const ops = parseQueryOperators(effectivePrompt);
  const unquotedClean =
    ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() || clean;
  const isTwoWord = !target && isTwoWordEntityQuery(effectivePrompt);
  const entityPhrase =
    target?.kind === 'person' ? target.value : isTwoWord ? unquotedClean : '';

  const byId = new Map<string, ParsedYtCandidate>();
  const ingest = (list: ParsedYtCandidate[]) => {
    for (const c of list) {
      const existing = byId.get(c.record.id);
      if (!existing) {
        byId.set(c.record.id, c);
      } else if (
        c.record.snippet.length > existing.record.snippet.length ||
        (c.fromQuotedSearch && !existing.fromQuotedSearch)
      ) {
        byId.set(c.record.id, c);
      }
    }
  };

  const tStart = Date.now();
  const canFallback = () =>
    !ctx?.signal?.aborted && (Boolean(ctx?.thorough) || Date.now() - tStart < 2200);

  if (entityPhrase) {
    const ctxStr =
      target?.kind === 'person'
        ? (target.contextTerms ?? []).slice(0, 2).join(' ')
        : '';
    const qNative = `"${entityPhrase}"${ctxStr ? ` ${ctxStr}` : ''}`;
    const foldedEntity = foldDiacritics(entityPhrase);
    const qAscii =
      foldedEntity.toLowerCase() !== entityPhrase.toLowerCase()
        ? `"${foldedEntity}"${ctxStr ? ` ${ctxStr}` : ''}`
        : null;

    const nativeHits = await fetchYouTubeSearch(
      qNative,
      lens,
      true,
      timeoutMs,
      ctx?.signal,
    );
    ingest(nativeHits);

    if (byId.size < 3 && qAscii && canFallback()) {
      try {
        const asciiHits = await fetchYouTubeSearch(
          qAscii,
          lens,
          true,
          resolveTimeoutMs(1800, ctx, 3800),
          ctx?.signal,
        );
        ingest(asciiHits);
      } catch {
        // Keep primary quoted hits
      }
    }

    if (byId.size < 3 && canFallback()) {
      try {
        const unquoted = await fetchYouTubeSearch(
          entityPhrase,
          lens,
          false,
          resolveTimeoutMs(1800, ctx, 3800),
          ctx?.signal,
        );
        ingest(unquoted);
      } catch {
        // Keep exact quoted hits if unquoted fallback fails
      }
    }
  } else if (target?.kind === 'handle') {
    const quoted = await fetchYouTubeSearch(
      `"${target.value}"`,
      lens,
      true,
      timeoutMs,
      ctx?.signal,
    );
    ingest(quoted);

    if (byId.size < 3 && canFallback()) {
      try {
        const unquoted = await fetchYouTubeSearch(
          target.value,
          lens,
          false,
          resolveTimeoutMs(1800, ctx, 3800),
          ctx?.signal,
        );
        ingest(unquoted);
      } catch {
        // Keep quoted hits
      }
    }
  } else {
    const generalQuery =
      ops.exactPhrases.length > 0 && rawPrompt?.trim() ? rawPrompt.trim() : clean;
    const generalHits = await fetchYouTubeSearch(
      generalQuery,
      lens,
      ops.exactPhrases.length > 0,
      timeoutMs,
      ctx?.signal,
    );
    ingest(generalHits);
  }

  const baseCandidates = Array.from(byId.values()).slice(0, 15);
  const matchesTarget = buildTargetMatcher(target, isTwoWord ? unquotedClean : undefined);
  const isEntityOrHandleLookup =
    target?.kind === 'handle' || target?.kind === 'person' || isTwoWord;

  // Channels whose name/@handle (or a linked social URL) matches the target.
  // Synthetic channel/linked-profile cards were removed: they bypassed
  // relevance filtering and ranked unrelated profiles at the top.
  const confirmedChannelUrls = new Set<string>();

  for (const cand of baseCandidates) {
    const searchable = [
      cand.record.title,
      cand.rawDesc,
      cand.record.snippet,
      cand.channelName,
      cand.record.url,
      ...cand.linkedSocials.map((s) => s.url),
    ].join(' ');

    const isTargetMatch = isEntityOrHandleLookup && matchesTarget(searchable);
    const channelOrLinkedOwnsTarget =
      Boolean(cand.channelName && matchesTarget(cand.channelName)) ||
      Boolean(cand.channelHandle && matchesTarget(cand.channelHandle)) ||
      cand.linkedSocials.some((s) => matchesTarget(s.url));

    if (isTargetMatch && channelOrLinkedOwnsTarget && cand.channelName) {
      if (cand.channelHandle) {
        cand.record.metadata = {
          ...cand.record.metadata,
          discoveredHandles: cand.channelHandle,
        };
      }
      if (cand.channelUrl) {
        confirmedChannelUrls.add(cand.channelUrl.toLowerCase());
      }
    }
  }

  // Mark sibling videos on the same confirmed channel returned by exact-quoted search
  for (const cand of baseCandidates) {
    if (
      cand.kind === 'video' &&
      cand.fromQuotedSearch &&
      cand.channelUrl &&
      confirmedChannelUrls.has(cand.channelUrl.toLowerCase())
    ) {
      cand.record.metadata = {
        ...cand.record.metadata,
        exactIndexMatch: 'youtube-channel',
      };
    }
  }

  return baseCandidates.map((c) => c.record).slice(0, 20);
}
