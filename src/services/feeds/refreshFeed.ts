// Re-fetches a saved feed and adds only the articles it does not have yet. Known articles, their
// content and their analysis state stay untouched, and so does the feed's own row.
// Returns result codes; the UI maps them to catalog strings.
import type { FeedRepo } from '../../data/repos/feeds';
import type { HttpPort } from '../../platform/httpPort';
import { type FetchFeedError, fetchFeed, toNewArticles } from './fetchFeed';

export type RefreshFeedError = 'feed-missing' | FetchFeedError | 'save-failed';

export type RefreshFeedResult =
  | { kind: 'refreshed'; added: number }
  | { kind: 'http-error'; status: number }
  | { kind: RefreshFeedError };

export type RefreshFeedDeps = {
  http: HttpPort;
  feeds: FeedRepo;
  now: () => number;
};

export async function refreshFeed(
  feedId: number,
  deps: RefreshFeedDeps,
): Promise<RefreshFeedResult> {
  const saved = await deps.feeds.findById(feedId);
  if (saved === undefined) {
    return { kind: 'feed-missing' };
  }

  const fetched = await fetchFeed(deps.http, saved.url);
  if (fetched.kind === 'html-page') {
    return { kind: 'html-page' };
  }
  if (fetched.kind !== 'fetched') {
    return fetched;
  }

  try {
    const added = await deps.feeds.insertNewArticles(
      feedId,
      toNewArticles(fetched.feed.items),
      deps.now(),
    );
    return { kind: 'refreshed', added };
  } catch {
    return { kind: 'save-failed' };
  }
}
