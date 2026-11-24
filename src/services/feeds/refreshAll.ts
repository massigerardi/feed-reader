// Re-fetches every saved feed, a few at a time, through refreshFeed, and totals the outcome.
// New articles are saved without analysis rows, so they stay pending for analysis.
// Returns counts; the UI maps them to catalog strings.
import { type RefreshFeedDeps, type RefreshFeedResult, refreshFeed } from './refreshFeed';

export const REFRESH_CONCURRENCY = 4;

export type RefreshAllResult =
  | { kind: 'done'; feeds: number; newArticles: number; failedFeeds: number }
  | { kind: 'offline' };

export type RefreshAllDeps = RefreshFeedDeps & { isOnline: () => Promise<boolean> };

export async function refreshAll(deps: RefreshAllDeps): Promise<RefreshAllResult> {
  if (!(await deps.isOnline())) {
    return { kind: 'offline' };
  }

  const feeds = await deps.feeds.list();
  const results: RefreshFeedResult[] = [];
  let next = 0;
  // Each worker claims the next unclaimed feed until none is left.
  const worker = async () => {
    while (next < feeds.length) {
      const feed = feeds[next++];
      results.push(await refreshFeed(feed.id, deps));
    }
  };
  await Promise.all(Array.from({ length: Math.min(REFRESH_CONCURRENCY, feeds.length) }, worker));

  let newArticles = 0;
  let failedFeeds = 0;
  for (const result of results) {
    if (result.kind === 'refreshed') {
      newArticles += result.added;
    } else if (result.kind !== 'feed-missing') {
      failedFeeds++;
    }
  }
  return { kind: 'done', feeds: feeds.length, newArticles, failedFeeds };
}

// Wraps `run` so that a call made while a run is in flight joins it instead of starting another.
export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    inFlight ??= run().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
