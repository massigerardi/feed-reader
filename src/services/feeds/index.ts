// Feed actions for the UI, wired to the platform adapters and the shared app database.
import { type ArticleRepo, createArticleRepo } from '../../data/repos/articles';
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import { http } from '../../platform/http';
import { isOnline } from '../../platform/network';
import { getLastRefreshAt, setLastRefreshAt } from '../../platform/preferences';
import { appDatabase } from '../database';
import { type AddFeedOptions, type AddFeedResult, addFeed } from './addFeed';
import { shouldAutoRefresh } from './autoRefresh';
import { discoverFeeds, extractFeedLinks } from './discoverFeeds';
import { compareFeedsByName } from './feedOrder';
import { type RefreshAllResult, refreshAll, singleFlight } from './refreshAll';
import { type RefreshFeedResult, refreshFeed } from './refreshFeed';

export type { FeedCandidate } from '../../core';
export type { AddFeedError, AddFeedOptions, AddFeedResult } from './addFeed';
export { AUTO_REFRESH_AFTER_MS, shouldAutoRefresh } from './autoRefresh';
export { compareFeedsByName } from './feedOrder';
export type { RefreshAllResult } from './refreshAll';
export type { RefreshFeedError, RefreshFeedResult } from './refreshFeed';
export type { Feed };

// A feed with how many articles the reading list shows from it that are still unread.
export type FeedWithStats = Feed & { unreadCount: number };

let repo: Promise<FeedRepo> | null = null;

function feedRepo(): Promise<FeedRepo> {
  repo ??= appDatabase().then(createFeedRepo);
  return repo;
}

let articlesRepo: Promise<ArticleRepo> | null = null;

function articleRepo(): Promise<ArticleRepo> {
  articlesRepo ??= appDatabase().then(createArticleRepo);
  return articlesRepo;
}

// The Feeds tab's list: every feed with its unread count, by title (case and accents ignored),
// then by id.
export async function listFeedsWithStats(): Promise<FeedWithStats[]> {
  const feeds = await (await feedRepo()).list();
  const counts = await (await articleRepo()).unreadCountsByFeed();
  return feeds
    .map((feed) => ({ ...feed, unreadCount: counts.get(feed.id) ?? 0 }))
    .sort(compareFeedsByName);
}

export async function addFeedByUrl(
  input: string,
  options?: AddFeedOptions,
): Promise<AddFeedResult> {
  return addFeed(
    input,
    {
      http,
      feeds: await feedRepo(),
      now: Date.now,
      discover: (page) => discoverFeeds(page, { http, extractLinks: extractFeedLinks }),
    },
    options,
  );
}

export async function refreshFeedById(feedId: number): Promise<RefreshFeedResult> {
  return refreshFeed(feedId, { http, feeds: await feedRepo(), now: Date.now });
}

// Refreshes every saved feed. A call made while a refresh runs gets that refresh's result. A run
// that went online records its time, even when some feeds failed.
export const refreshAllFeeds: () => Promise<RefreshAllResult> = singleFlight(async () => {
  const result = await refreshAll({ http, feeds: await feedRepo(), now: Date.now, isOnline });
  if (result.kind === 'done') {
    await setLastRefreshAt(Date.now());
  }
  return result;
});

// True when the last completed refresh is more than 15 minutes old, or there is none.
export async function isAutoRefreshDue(): Promise<boolean> {
  return shouldAutoRefresh(await getLastRefreshAt(), Date.now());
}
