import { SearchLens, SearchRecord } from '@/types/search';
import { detectOsintTarget } from '@/lib/osintDetect';
import {
  cleanDateString,
  ConnectorRunContext,
  fetchJsonWithTimeout,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
} from './http';

interface HnHit {
  objectID?: string;
  title?: string | null;
  story_title?: string | null;
  url?: string | null;
  story_url?: string | null;
  author?: string | null;
  created_at?: string | null;
  points?: number | null;
  num_comments?: number | null;
  story_text?: string | null;
  comment_text?: string | null;
}

interface HnAlgoliaResponse {
  hits?: HnHit[];
}

export async function searchHackerNews(
  query: string,
  lens: SearchLens,
  rawPrompt?: string,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const target = detectOsintTarget(rawPrompt || query, { lens });
  const searchTerm =
    target?.kind === 'handle'
      ? target.value
      : target?.kind === 'domain'
        ? target.value
        : query.trim();

  if (!searchTerm) return [];

  const timeoutMs = resolveTimeoutMs(3800, ctx, 7500);
  const storyParams = new URLSearchParams({
    query: searchTerm,
    tags: 'story',
    hitsPerPage: '12',
  });

  const shouldProbeComments = Boolean(target || lens === 'osint');
  const storyPromise = fetchJsonWithTimeout<HnAlgoliaResponse>(
    `https://hn.algolia.com/api/v1/search?${storyParams.toString()}`,
    {},
    timeoutMs,
    ctx?.signal,
  );

  let hits: HnHit[] = [];
  if (shouldProbeComments) {
    const commentTags =
      target?.kind === 'handle' ? `author_${target.value}` : 'comment';
    const commentParams = new URLSearchParams({
      query: target?.kind === 'handle' ? '' : searchTerm,
      tags: commentTags,
      hitsPerPage: '8',
    });
    const [storyRes, commentRes] = await Promise.allSettled([
      storyPromise,
      fetchJsonWithTimeout<HnAlgoliaResponse>(
        `https://hn.algolia.com/api/v1/search?${commentParams.toString()}`,
        {},
        timeoutMs,
        ctx?.signal,
      ),
    ]);
    if (storyRes.status === 'rejected' && commentRes.status === 'rejected') {
      throw storyRes.reason;
    }
    const storyHits =
      storyRes.status === 'fulfilled'
        ? (storyRes.value.hits ?? []).filter((h) => h.objectID)
        : [];
    const commentHits =
      commentRes.status === 'fulfilled'
        ? (commentRes.value.hits ?? []).filter((h) => h.objectID)
        : [];
    if (target?.kind === 'handle') {
      // Prioritize authored stories/comments first for handle targets
      hits = [...commentHits, ...storyHits];
    } else if (lens === 'osint' || storyHits.length < 3) {
      hits = [...storyHits, ...commentHits];
    } else {
      hits = storyHits;
    }
  } else {
    const storyResp = await storyPromise;
    hits = (storyResp.hits ?? []).filter((h) => h.objectID);
  }

  const seenIds = new Set<string>();
  const records: SearchRecord[] = [];

  for (const hit of hits) {
    const oid = hit.objectID;
    if (!oid || seenIds.has(oid)) continue;
    seenIds.add(oid);

    const isComment = Boolean(!hit.title && hit.comment_text);
    const titleText =
      stripHtml(hit.title || hit.story_title) ||
      (isComment
        ? `HN Comment by ${hit.author || 'user'}`
        : `Hacker News #${oid}`);

    const hnUrl = `https://news.ycombinator.com/item?id=${oid}`;
    const extUrl = hit.url || hit.story_url || '';
    let extHost = '';
    if (extUrl) {
      try {
        extHost = new URL(extUrl).hostname.replace(/^www\./, '');
      } catch {
        extHost = '';
      }
    }

    const bodyText = stripHtml(hit.story_text || hit.comment_text || '');
    const metaParts = [
      hit.points != null ? `${hit.points} pts` : null,
      hit.num_comments != null ? `${hit.num_comments} comments` : null,
      extHost ? `Linked domain: ${extHost}` : null,
    ].filter(Boolean);

    const snippet = truncateText(
      [metaParts.join(' · '), bodyText].filter(Boolean).join(' — ') ||
        'Hacker News community discussion thread.',
      340,
    );

    const isHandleAuthorMatch =
      target?.kind === 'handle' &&
      hit.author?.toLowerCase() === target.value.toLowerCase();

    records.push({
      id: `hn:${oid}`,
      title: truncateText(titleText, 160),
      url: hnUrl,
      sourceId: 'hackernews',
      sourceName: 'Hacker News',
      tier: 'community',
      lens,
      date: cleanDateString(hit.created_at),
      snippet,
      authors: hit.author ? [hit.author] : [],
      tags: [
        'Hacker News',
        ...(isComment ? ['Comment'] : ['Thread']),
        ...(extHost ? [extHost] : []),
      ],
      rawEntities: [
        ...(hit.author ? [hit.author] : []),
        ...(extHost ? [extHost] : []),
      ],
      metadata: {
        ...(hit.points != null ? { points: hit.points } : {}),
        ...(hit.num_comments != null ? { comments: hit.num_comments } : {}),
        ...(isHandleAuthorMatch ? { osintExact: 2 } : {}),
      },
    });

    if (records.length >= 14) break;
  }

  return records;
}
