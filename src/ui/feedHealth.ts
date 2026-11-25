// The one health hint a Feeds-tab row shows on line 2 (UI-SPEC "Feeds tab"), in priority order: the
// last fetch failed, else no new articles for STALE_DAYS or more, else when it was last fetched.
export const STALE_DAYS = 30;

const DAY = 86_400_000;

export type FeedHealthHint =
  | { kind: 'failed' }
  | { kind: 'stale'; days: number }
  | { kind: 'updated'; at: number }
  | { kind: 'never' };

export type FeedHealthFields = {
  lastError: string | null;
  lastFetchedAt: number | null;
  lastNewArticleAt: number | null;
  createdAt: number;
};

export function feedHealthHint(feed: FeedHealthFields, now: number): FeedHealthHint {
  if (feed.lastError !== null) {
    return { kind: 'failed' };
  }
  // A feed that never added articles counts from when it was added.
  const days = Math.floor((now - (feed.lastNewArticleAt ?? feed.createdAt)) / DAY);
  if (days >= STALE_DAYS) {
    return { kind: 'stale', days };
  }
  if (feed.lastFetchedAt !== null) {
    return { kind: 'updated', at: feed.lastFetchedAt };
  }
  return { kind: 'never' };
}
