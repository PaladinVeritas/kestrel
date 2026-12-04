import { SearchLens, SearchRecord } from '@/types/search';
import {
  detectOsintTarget,
  foldDiacritics,
  isTwoWordEntityQuery,
} from '@/lib/osintDetect';
import { parseQueryOperators } from '@/lib/queryOperators';
import {
  ConnectorRunContext,
  fetchJsonWithTimeout,
  HttpStatusError,
  isAbortError,
  resolveTimeoutMs,
  stripHtml,
  truncateText,
  escapeRegExp,
} from './http';

async function fetchArcticShiftWithRetry<T>(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await fetchJsonWithTimeout<T>(url, {}, timeoutMs, signal);
  } catch (err) {
    const isThrottle =
      err instanceof HttpStatusError &&
      (err.status === 422 || err.status === 429 || err.status >= 500);
    if (!isThrottle || signal?.aborted) {
      throw err;
    }
    await new Promise((r) => setTimeout(r, 400));
    if (signal?.aborted) throw err;
    // Strip sort=desc on fallback retry if throttled
    const fallbackUrl = url.replace(/[&?]sort=desc\b/i, '');
    return fetchJsonWithTimeout<T>(fallbackUrl, {}, timeoutMs, signal);
  }
}

interface RedditSubmissionItem {
  id?: string;
  title?: string;
  selftext?: string;
  subreddit?: string;
  author?: string;
  permalink?: string;
  created_utc?: number;
  score?: number;
  num_comments?: number;
  url?: string;
}

interface RedditCommentItem {
  id?: string;
  body?: string;
  subreddit?: string;
  author?: string;
  permalink?: string;
  link_id?: string;
  link_title?: string;
  created_utc?: number;
  score?: number;
}

interface RedditArchiveResponse<T> {
  data?: T[];
}

function containsExactHandleToken(text: string, handle: string): boolean {
  if (!text || !handle) return false;
  const escaped = escapeRegExp(handle.trim());
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
}

function formatUtcDate(createdUtc?: number): string | undefined {
  if (typeof createdUtc !== 'number' || createdUtc <= 0) return undefined;
  try {
    return new Date(createdUtc * 1000).toISOString().slice(0, 10);
  } catch {
    return undefined;
  }
}

function cleanAuthorName(author?: string): string | undefined {
  const trimmed = author?.trim();
  if (!trimmed || trimmed === '[deleted]' || trimmed === '[removed]') {
    return undefined;
  }
  return trimmed;
}

function mapRedditPostRecord(
  item: RedditSubmissionItem,
  lens: SearchLens,
  exactLevel: 0 | 1 | 2,
  providerLabel: 'Reddit (PullPush)' | 'Reddit (Arctic Shift)',
): SearchRecord | null {
  const id = item.id?.trim();
  const title = stripHtml(item.title ?? '');
  if (!id || !title) return null;

  const subreddit = item.subreddit?.trim() || 'reddit';
  const cleanAuthor = cleanAuthorName(item.author);

  const permalink = item.permalink?.trim();
  const postUrl = permalink
    ? permalink.startsWith('http')
      ? permalink
      : `https://www.reddit.com${permalink.startsWith('/') ? '' : '/'}${permalink}`
    : item.url?.trim() || `https://www.reddit.com/r/${subreddit}/comments/${id}/`;

  const dateStr = formatUtcDate(item.created_utc);
  const score = typeof item.score === 'number' ? item.score : 0;
  const comments = typeof item.num_comments === 'number' ? item.num_comments : 0;
  const body = stripHtml(item.selftext ?? '');
  const snippetBody =
    body && body !== '[deleted]' && body !== '[removed]' ? body : '';

  const snippet = truncateText(
    [
      `r/${subreddit} · ${score} pts · ${comments} comments`,
      cleanAuthor
        ? exactLevel > 0
          ? `by u/${cleanAuthor} (username match — verify identity independently)`
          : `by u/${cleanAuthor}`
        : null,
      snippetBody ? `— ${snippetBody}` : null,
    ]
      .filter(Boolean)
      .join(' '),
    330,
  );

  return {
    id: `rd:${id}`,
    title: truncateText(title, 160),
    url: postUrl,
    sourceId: 'reddit',
    sourceName: providerLabel,
    tier: 'community',
    lens,
    date: dateStr,
    snippet,
    authors: cleanAuthor ? [`u/${cleanAuthor}`] : [],
    tags: [
      `r/${subreddit}`,
      'Reddit',
      'Post',
      `${score} pts`,
      `${comments} comments`,
    ],
    rawEntities: [
      `r/${subreddit}`,
      ...(cleanAuthor ? [`u/${cleanAuthor}`] : []),
    ],
    metadata: {
      subreddit,
      score,
      comments,
      kind: 'post',
      createdUtc: typeof item.created_utc === 'number' ? item.created_utc : 0,
      ...(exactLevel > 0 ? { osintExact: exactLevel } : {}),
    },
  };
}

function mapRedditCommentRecord(
  item: RedditCommentItem,
  lens: SearchLens,
  exactLevel: 0 | 1 | 2,
  providerLabel: 'Reddit (PullPush)' | 'Reddit (Arctic Shift)' = 'Reddit (Arctic Shift)',
): SearchRecord | null {
  const id = item.id?.trim();
  const rawBody = stripHtml(item.body ?? '');
  if (!id || !rawBody || rawBody === '[deleted]' || rawBody === '[removed]') {
    return null;
  }

  const subreddit = item.subreddit?.trim() || 'reddit';
  const cleanAuthor = cleanAuthorName(item.author);
  const permalink = item.permalink?.trim();
  const cleanLinkId = item.link_id?.trim().replace(/^t3_/i, '');
  const commentUrl = permalink
    ? permalink.startsWith('http')
      ? permalink
      : `https://www.reddit.com${permalink.startsWith('/') ? '' : '/'}${permalink}`
    : cleanLinkId
      ? `https://www.reddit.com/r/${subreddit}/comments/${cleanLinkId}/_/${id}/`
      : `https://www.reddit.com/r/${subreddit}/`;

  const dateStr = formatUtcDate(item.created_utc);
  const score = typeof item.score === 'number' ? item.score : 0;
  const linkTitle = stripHtml(item.link_title ?? '');
  const title = linkTitle
    ? `Comment on "${linkTitle}"`
    : `Comment in r/${subreddit} — ${rawBody}`;

  const snippet = truncateText(
    [
      `r/${subreddit} · Comment · ${score} pts`,
      cleanAuthor
        ? exactLevel > 0
          ? `by u/${cleanAuthor} (username match — verify identity independently)`
          : `by u/${cleanAuthor}`
        : null,
      `— ${rawBody}`,
    ]
      .filter(Boolean)
      .join(' '),
    330,
  );

  return {
    id: `rd:c:${id}`,
    title: truncateText(title, 160),
    url: commentUrl,
    sourceId: 'reddit',
    sourceName: providerLabel,
    tier: 'community',
    lens,
    date: dateStr,
    snippet,
    authors: cleanAuthor ? [`u/${cleanAuthor}`] : [],
    tags: [`r/${subreddit}`, 'Reddit', 'Comment', `${score} pts`],
    rawEntities: [
      `r/${subreddit}`,
      ...(cleanAuthor ? [`u/${cleanAuthor}`] : []),
    ],
    metadata: {
      subreddit,
      score,
      kind: 'comment',
      createdUtc: typeof item.created_utc === 'number' ? item.created_utc : 0,
      ...(exactLevel > 0 ? { osintExact: exactLevel } : {}),
    },
  };
}

export async function searchReddit(
  query: string,
  lens: SearchLens,
  rawPrompt?: string,
  ctx?: ConnectorRunContext,
): Promise<SearchRecord[]> {
  const target = detectOsintTarget(rawPrompt || query, { lens });
  const pullPushBase = 'https://api.pullpush.io/reddit/search/submission/';
  const arcticPostsBase = 'https://arctic-shift.photon-reddit.com/api/posts/search';
  const arcticCommentsBase =
    'https://arctic-shift.photon-reddit.com/api/comments/search';

  if (target?.kind === 'handle') {
    const handle = target.value;
    const handleLower = handle.toLowerCase();
    const exactLevel: 1 | 2 = target.platformHint === 'reddit' ? 1 : 2;
    const asTimeoutMs = resolveTimeoutMs(5400, ctx, 8500);
    const ppTimeoutMs = resolveTimeoutMs(2600, ctx, 5000);

    const ppAuthorParams = new URLSearchParams({
      author: handle,
      size: '10',
      sort: 'desc',
      sort_type: 'created_utc',
    });
    // Omit sort=desc on Arctic Shift /api/posts/search to avoid HTTP 422 Timeout errors
    const asPostParams = new URLSearchParams({
      author: handle,
      limit: '10',
    });
    const asCommentParams = new URLSearchParams({
      author: handle,
      limit: '10',
      sort: 'desc',
    });

    // Give PullPush an independent AbortController: if Arctic Shift already yields verified
    // author records, abort a hanging PullPush call after a 500ms grace period so slow PullPush
    // spikes never push the sweep past Fast-mode deadlines.
    const ppCtrl = new AbortController();
    let ppTimer: ReturnType<typeof setTimeout> | null = null;
    let ppGraceTimer: ReturnType<typeof setTimeout> | null = null;
    const onCallerAbort = () => {
      ppCtrl.abort(ctx?.signal?.reason);
    };
    if (ctx?.signal) {
      if (ctx.signal.aborted) {
        ppCtrl.abort(ctx.signal.reason);
      } else {
        ctx.signal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }
    ppTimer = setTimeout(() => {
      ppCtrl.abort(new DOMException('PullPush handle timeout', 'AbortError'));
    }, ppTimeoutMs);

    // Run Arctic Shift posts then comments sequentially (120ms spacing) to avoid triggering
    // Arctic Shift's per-IP concurrent-query 422 throttle, in parallel with PullPush.
    const asBothPromise = (async (): Promise<
      [
        PromiseSettledResult<RedditArchiveResponse<RedditSubmissionItem>>,
        PromiseSettledResult<RedditArchiveResponse<RedditCommentItem>>,
      ]
    > => {
      let postSettled: PromiseSettledResult<
        RedditArchiveResponse<RedditSubmissionItem>
      >;
      try {
        const postVal = await fetchArcticShiftWithRetry<
          RedditArchiveResponse<RedditSubmissionItem>
        >(`${arcticPostsBase}?${asPostParams.toString()}`, asTimeoutMs, ctx?.signal);
        postSettled = { status: 'fulfilled', value: postVal };
      } catch (reason) {
        postSettled = { status: 'rejected', reason };
      }

      if (!ctx?.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 120));
      }

      let commentSettled: PromiseSettledResult<
        RedditArchiveResponse<RedditCommentItem>
      >;
      if (ctx?.signal?.aborted) {
        commentSettled = {
          status: 'rejected',
          reason: ctx.signal.reason ?? new DOMException('Aborted', 'AbortError'),
        };
      } else {
        try {
          const commVal = await fetchArcticShiftWithRetry<
            RedditArchiveResponse<RedditCommentItem>
          >(
            `${arcticCommentsBase}?${asCommentParams.toString()}`,
            asTimeoutMs,
            ctx?.signal,
          );
          commentSettled = { status: 'fulfilled', value: commVal };
        } catch (reason) {
          commentSettled = { status: 'rejected', reason };
        }
      }

      const hasAsPosts =
        postSettled.status === 'fulfilled' &&
        (postSettled.value.data ?? []).some(
          (p) => p.author?.trim().toLowerCase() === handleLower,
        );
      if (hasAsPosts && !ppCtrl.signal.aborted) {
        ppGraceTimer = setTimeout(() => {
          ppCtrl.abort(new DOMException('Arctic Shift settled first', 'AbortError'));
        }, 400);
      }
      return [postSettled, commentSettled];
    })();

    const ppPromise = fetchJsonWithTimeout<
      RedditArchiveResponse<RedditSubmissionItem>
    >(
      `${pullPushBase}?${ppAuthorParams.toString()}`,
      {},
      ppTimeoutMs,
      ppCtrl.signal,
    )
      .then((value) => ({ status: 'fulfilled' as const, value }))
      .catch((reason) => ({ status: 'rejected' as const, reason }));

    let asPostRes: PromiseSettledResult<RedditArchiveResponse<RedditSubmissionItem>>;
    let asCommentRes: PromiseSettledResult<RedditArchiveResponse<RedditCommentItem>>;
    let ppAuthorRes: PromiseSettledResult<RedditArchiveResponse<RedditSubmissionItem>>;

    try {
      const [[settledAsPost, settledAsComment], settledPp] = await Promise.all([
        asBothPromise,
        ppPromise,
      ]);
      asPostRes = settledAsPost;
      asCommentRes = settledAsComment;
      ppAuthorRes = settledPp;
    } finally {
      if (ppTimer) clearTimeout(ppTimer);
      if (ppGraceTimer) clearTimeout(ppGraceTimer);
      if (ctx?.signal) {
        ctx.signal.removeEventListener('abort', onCallerAbort);
      }
    }

    const dedupedPosts = new Map<
      string,
      { item: RedditSubmissionItem; provider: 'Reddit (PullPush)' | 'Reddit (Arctic Shift)' }
    >();

    const ingestPost = (
      item: RedditSubmissionItem,
      provider: 'Reddit (PullPush)' | 'Reddit (Arctic Shift)',
    ) => {
      const id = item.id?.trim();
      if (!id) return;
      if (item.author?.trim().toLowerCase() !== handleLower) return;

      const existing = dedupedPosts.get(id);
      if (!existing) {
        dedupedPosts.set(id, { item, provider });
        return;
      }
      const existingTextLen = existing.item.selftext?.length ?? 0;
      const nextTextLen = item.selftext?.length ?? 0;
      const existingScore = existing.item.score ?? 0;
      const nextScore = item.score ?? 0;
      if (nextScore > existingScore || nextTextLen > existingTextLen) {
        dedupedPosts.set(id, { item, provider });
      }
    };

    if (ppAuthorRes.status === 'fulfilled') {
      for (const item of ppAuthorRes.value.data ?? []) {
        ingestPost(item, 'Reddit (PullPush)');
      }
    }
    if (asPostRes.status === 'fulfilled') {
      for (const item of asPostRes.value.data ?? []) {
        ingestPost(item, 'Reddit (Arctic Shift)');
      }
    }

    const sortDeterministic = (a: SearchRecord, b: SearchRecord) => {
      const dt =
        Number(b.metadata?.createdUtc ?? 0) - Number(a.metadata?.createdUtc ?? 0);
      return dt !== 0 ? dt : a.id.localeCompare(b.id);
    };

    const postRecords = Array.from(dedupedPosts.values())
      .map(({ item, provider }) =>
        mapRedditPostRecord(item, lens, exactLevel, provider),
      )
      .filter((r): r is SearchRecord => r !== null)
      .sort(sortDeterministic);

    const seenCommentIds = new Set<string>();
    const commentRecords: SearchRecord[] = [];
    if (asCommentRes.status === 'fulfilled') {
      for (const item of asCommentRes.value.data ?? []) {
        const id = item.id?.trim();
        if (!id || seenCommentIds.has(id)) continue;
        if (item.author?.trim().toLowerCase() !== handleLower) continue;
        const mapped = mapRedditCommentRecord(item, lens, exactLevel);
        if (mapped) {
          seenCommentIds.add(id);
          commentRecords.push(mapped);
        }
      }
      commentRecords.sort(sortDeterministic);
    }

    if (postRecords.length > 0 || commentRecords.length > 0) {
      // Ensure active commenters also surface alongside posts (up to 12 combined)
      const reservedPosts =
        commentRecords.length > 0
          ? postRecords.slice(0, 7)
          : postRecords.slice(0, 12);
      const remainingSlots = Math.max(4, 12 - reservedPosts.length);
      const reservedComments = commentRecords.slice(0, remainingSlots);
      return [...reservedPosts, ...reservedComments]
        .sort(sortDeterministic)
        .slice(0, 12);
    }

    // Fallback: keyword mention search only if author posts + comments were empty without full upstream timeout
    const firstAuthorRejection =
      ppAuthorRes.status === 'rejected' &&
      asPostRes.status === 'rejected' &&
      asCommentRes.status === 'rejected'
        ? ppAuthorRes.reason
        : null;
    const allTimedOut =
      ppAuthorRes.status === 'rejected' &&
      asPostRes.status === 'rejected' &&
      asCommentRes.status === 'rejected' &&
      isAbortError(ppAuthorRes.reason) &&
      isAbortError(asPostRes.reason) &&
      isAbortError(asCommentRes.reason);

    if (!ctx?.signal?.aborted && !allTimedOut) {
      const mentionParams = new URLSearchParams({
        q: handle,
        size: '8',
        sort: 'desc',
        sort_type: 'created_utc',
      });
      try {
        const mentionResp = await fetchJsonWithTimeout<
          RedditArchiveResponse<RedditSubmissionItem>
        >(
          `${pullPushBase}?${mentionParams.toString()}`,
          {},
          resolveTimeoutMs(3200, ctx, 5500),
          ctx?.signal,
        );
        return (mentionResp.data ?? [])
          .filter((item) =>
            containsExactHandleToken(
              `${item.title ?? ''} ${item.selftext ?? ''} ${item.author ?? ''}`,
              handle,
            ),
          )
          .map((item) =>
            mapRedditPostRecord(item, lens, 0, 'Reddit (PullPush)'),
          )
          .filter((r): r is SearchRecord => r !== null)
          .slice(0, 6);
      } catch (mentionErr) {
        if (firstAuthorRejection) {
          throw firstAuthorRejection ?? mentionErr;
        }
        return [];
      }
    }

    if (firstAuthorRejection) {
      throw firstAuthorRejection;
    }
    return [];
  }

  const pullPushCommentBase = 'https://api.pullpush.io/reddit/search/comment/';
  const timeoutMs = resolveTimeoutMs(4200, ctx, 8500);
  const ops = parseQueryOperators(rawPrompt || query);
  const unquotedClean =
    ops.cleanedPrompt.replace(/"/g, ' ').replace(/\s+/g, ' ').trim() ||
    query.trim();
  const isTwoWordOsint =
    !target && lens === 'osint' && isTwoWordEntityQuery(rawPrompt || query);

  if (target?.kind === 'person' || isTwoWordOsint) {
    const phraseValue =
      target?.kind === 'person' ? target.value : unquotedClean;
    const foldedPhrase = foldDiacritics(phraseValue);
    const asciiValue =
      target?.kind === 'person'
        ? target.asciiValue
        : foldedPhrase.toLowerCase() !== phraseValue.toLowerCase()
          ? foldedPhrase
          : undefined;

    const fetchPersonReddit = async (phrase: string): Promise<SearchRecord[]> => {
      const subParams = new URLSearchParams({
        q: `"${phrase}"`,
        size: '10',
        sort: 'desc',
        sort_type: 'created_utc',
      });
      const comParams = new URLSearchParams({
        q: `"${phrase}"`,
        size: '10',
        sort: 'desc',
        sort_type: 'created_utc',
      });
      const [subRes, comRes] = await Promise.allSettled([
        fetchJsonWithTimeout<RedditArchiveResponse<RedditSubmissionItem>>(
          `${pullPushBase}?${subParams.toString()}`,
          {},
          timeoutMs,
          ctx?.signal,
        ),
        fetchJsonWithTimeout<RedditArchiveResponse<RedditCommentItem>>(
          `${pullPushCommentBase}?${comParams.toString()}`,
          {},
          timeoutMs,
          ctx?.signal,
        ),
      ]);
      if (subRes.status === 'rejected' && comRes.status === 'rejected') {
        throw subRes.reason;
      }
      const posts =
        subRes.status === 'fulfilled'
          ? (subRes.value.data ?? [])
              .map((it) => mapRedditPostRecord(it, lens, 0, 'Reddit (PullPush)'))
              .filter((r): r is SearchRecord => r !== null)
          : [];
      const comments =
        comRes.status === 'fulfilled'
          ? (comRes.value.data ?? [])
              .map((it) =>
                mapRedditCommentRecord(it, lens, 0, 'Reddit (PullPush)'),
              )
              .filter((r): r is SearchRecord => r !== null)
          : [];
      return [...posts, ...comments];
    };

    const combinedMap = new Map<string, SearchRecord>();
    const nativeHits = await fetchPersonReddit(phraseValue);
    for (const r of nativeHits) {
      if (!combinedMap.has(r.id)) combinedMap.set(r.id, r);
    }

    if (
      asciiValue &&
      combinedMap.size < 3 &&
      !ctx?.signal?.aborted
    ) {
      try {
        const asciiHits = await fetchPersonReddit(asciiValue);
        for (const r of asciiHits) {
          if (!combinedMap.has(r.id)) combinedMap.set(r.id, r);
        }
      } catch {
        // Keep native hits if ASCII pass fails
      }
    }

    return Array.from(combinedMap.values()).slice(0, 14);
  }

  const searchTerm =
    target?.kind === 'domain' ? target.rootLabel : query.trim();
  if (!searchTerm) return [];

  const params = new URLSearchParams({
    q: searchTerm,
    size: '14',
    sort: 'desc',
    sort_type: 'created_utc',
  });

  const resp = await fetchJsonWithTimeout<
    RedditArchiveResponse<RedditSubmissionItem>
  >(`${pullPushBase}?${params.toString()}`, {}, timeoutMs, ctx?.signal);

  return (resp.data ?? [])
    .map((item) => mapRedditPostRecord(item, lens, 0, 'Reddit (PullPush)'))
    .filter((r): r is SearchRecord => r !== null)
    .slice(0, 14);
}
