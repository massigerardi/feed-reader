// Re-fetches a saved feed and adds only the articles it does not have yet. Known articles, their
// content and their analysis state stay untouched. The feed's own row changes only in its health
// columns, where every outcome is recorded as a result code, never server text; for a feed that was
// imported unfetched, in its favicon and site URL while they are still NULL; and in its language
// while that is NULL. For a feed set to always fetch the full article, the new articles are handed
// to prefetch (D-10).
// Returns result codes; the UI maps them to catalog strings.
import type { FeedRepo, FetchOutcome, NewArticle } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import type { HttpPort } from '../../platform/httpPort';
import { fetchFavicon } from './favicon';
import { type FetchFeedError, type FetchFeedResult, fetchFeed, toNewArticles } from './fetchFeed';

export type RefreshFeedError = 'feed-missing' | FetchFeedError | 'save-failed';

export type RefreshFeedResult =
  | { kind: 'refreshed'; added: number }
  | { kind: 'http-error'; status: number }
  | { kind: RefreshFeedError };

type FetchedResult = Exclude<RefreshFeedResult, { kind: 'feed-missing' }>;

type FetchedFeed = Extract<FetchFeedResult, { kind: 'fetched' }>;

export type RefreshFeedDeps = {
  http: HttpPort;
  feeds: FeedRepo;
  now: () => number;
  // Starts extracting the pages of the articles a refresh added, without being awaited. Called
  // only for a feed set to always fetch the full article, with the new ids newest first.
  prefetch?: (ids: number[]) => void;
};

export async function refreshFeed(
  feedId: number,
  deps: RefreshFeedDeps,
): Promise<RefreshFeedResult> {
  const saved = await deps.feeds.findById(feedId);
  if (saved === undefined) {
    return { kind: 'feed-missing' };
  }

  const { result, fetched } = await fetchAndSave(saved, deps);
  if (result.kind === 'feed-missing') {
    // Removed while it was being fetched: nothing was saved, and there is no health to record.
    return result;
  }
  try {
    await deps.feeds.recordFetchResult(feedId, toFetchOutcome(result), deps.now());
  } catch {
    // The health columns are only a hint: a failed write never changes the refresh's result.
  }
  // An imported feed is saved without a favicon and has never had new articles. A feed with a
  // favicon makes no request here; one without that stays empty tries again on its next refresh.
  if (fetched !== null && saved.favicon === null && saved.lastNewArticleAt === null) {
    try {
      const favicon = await fetchFavicon(
        deps.http,
        fetched.feed.siteUrl ?? saved.siteUrl ?? fetched.url,
      );
      await deps.feeds.fillMissingMetadata(feedId, { favicon, siteUrl: fetched.feed.siteUrl });
    } catch {
      // Only a hint too: the next refresh of a still empty feed tries again.
    }
  }
  // Apart from the favicon fill, which runs only for a feed never fetched with new articles, so
  // every feed without a language gets one.
  if (fetched !== null && saved.language === null && fetched.feed.language !== null) {
    try {
      await deps.feeds.fillLanguage(feedId, fetched.feed.language);
    } catch {
      // Only a hint: the next refresh tries again.
    }
  }
  return result;
}

// The refresh's result, with the fetched feed when it was saved.
async function fetchAndSave(
  saved: Feed,
  deps: RefreshFeedDeps,
): Promise<{ result: RefreshFeedResult; fetched: FetchedFeed | null }> {
  const fetched = await fetchFeed(deps.http, saved.url);
  if (fetched.kind === 'html-page') {
    return { result: { kind: 'html-page' }, fetched: null };
  }
  if (fetched.kind !== 'fetched') {
    return { result: fetched, fetched: null };
  }

  let ids: number[] | null;
  try {
    // Inserted newest first, so the ids come back in the order prefetch wants them.
    ids = await deps.feeds.insertNewArticleIds(
      saved.id,
      newestFirst(toNewArticles(fetched.feed.items)),
      deps.now(),
    );
  } catch {
    return { result: { kind: 'save-failed' }, fetched: null };
  }
  if (ids === null) {
    return { result: { kind: 'feed-missing' }, fetched: null };
  }
  if (saved.fullArticle && ids.length > 0) {
    deps.prefetch?.(ids);
  }
  return { result: { kind: 'refreshed', added: ids.length }, fetched };
}

// The items by publishedAt, newest first, undated last; ties keep the feed's order. Items sharing
// an identity key all take the date of the first one, so they stay together in feed order and the
// repository still keeps the feed's first.
function newestFirst(items: NewArticle[]): NewArticle[] {
  const dates = new Map<string, number | null>();
  for (const item of items) {
    if (!dates.has(item.identityKey)) {
      dates.set(item.identityKey, item.publishedAt);
    }
  }
  const date = (item: NewArticle) => dates.get(item.identityKey) ?? null;
  return items.toSorted((a, b) => {
    const left = date(a);
    const right = date(b);
    if (left === null || right === null) {
      return (left === null ? 1 : 0) - (right === null ? 1 : 0);
    }
    return right - left;
  });
}

function toFetchOutcome(result: FetchedResult): FetchOutcome {
  switch (result.kind) {
    case 'refreshed':
      return { ok: true, added: result.added };
    case 'http-error':
      return { ok: false, error: 'http-error', status: result.status };
    default:
      return { ok: false, error: result.kind, status: null };
  }
}
