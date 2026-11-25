// Re-fetches a saved feed and adds only the articles it does not have yet. Known articles, their
// content and their analysis state stay untouched. The feed's own row changes only in its health
// columns, where every outcome is recorded as a result code, never server text.
// Returns result codes; the UI maps them to catalog strings.
import type { FeedRepo, FetchOutcome } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import type { HttpPort } from '../../platform/httpPort';
import { type FetchFeedError, fetchFeed, toNewArticles } from './fetchFeed';

export type RefreshFeedError = 'feed-missing' | FetchFeedError | 'save-failed';

export type RefreshFeedResult =
  | { kind: 'refreshed'; added: number }
  | { kind: 'http-error'; status: number }
  | { kind: RefreshFeedError };

type FetchedResult = Exclude<RefreshFeedResult, { kind: 'feed-missing' }>;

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

  const result = await fetchAndSave(saved, deps);
  if (result.kind === 'feed-missing') {
    // Removed while it was being fetched: nothing was saved, and there is no health to record.
    return result;
  }
  try {
    await deps.feeds.recordFetchResult(feedId, toFetchOutcome(result), deps.now());
  } catch {
    // The health columns are only a hint: a failed write never changes the refresh's result.
  }
  return result;
}

async function fetchAndSave(saved: Feed, deps: RefreshFeedDeps): Promise<RefreshFeedResult> {
  const fetched = await fetchFeed(deps.http, saved.url);
  if (fetched.kind === 'html-page') {
    return { kind: 'html-page' };
  }
  if (fetched.kind !== 'fetched') {
    return fetched;
  }

  try {
    const added = await deps.feeds.insertNewArticles(
      saved.id,
      toNewArticles(fetched.feed.items),
      deps.now(),
    );
    return added === null ? { kind: 'feed-missing' } : { kind: 'refreshed', added };
  } catch {
    return { kind: 'save-failed' };
  }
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
