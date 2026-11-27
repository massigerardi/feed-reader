// Feed actions for the UI, wired to the platform adapters and the shared app database.
import { type ArticleRepo, createArticleRepo } from '../../data/repos/articles';
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import { http } from '../../platform/http';
import { isOnline } from '../../platform/network';
import { getLastRefreshAt, setLastRefreshAt } from '../../platform/preferences';
import { appDatabase } from '../database';
import { enqueuePrefetchById } from '../reader';
import { type AddFeedOptions, type AddFeedResult, addFeed } from './addFeed';
import { shouldAutoRefresh } from './autoRefresh';
import { discoverFeeds, extractFeedLinks } from './discoverFeeds';
import { compareFeedsByName } from './feedOrder';
import { type RefreshAllResult, refreshAll, singleFlight } from './refreshAll';
import { type RefreshFeedResult, refreshFeed } from './refreshFeed';
import { removeFeed } from './removeFeed';
import { applySuggestedCountries } from './sourceCountries';
import { type ChangeFeedUrlResult, changeFeedUrl, renameFeed } from './updateFeed';

export type { FeedCandidate } from '../../core';
export type { AddFeedError, AddFeedOptions, AddFeedResult } from './addFeed';
export { AUTO_REFRESH_AFTER_MS, shouldAutoRefresh } from './autoRefresh';
export { compareFeedsByName } from './feedOrder';
export type { RefreshAllResult } from './refreshAll';
export type { RefreshFeedError, RefreshFeedResult } from './refreshFeed';
export type { ChangeFeedUrlResult } from './updateFeed';
export type { Feed };

// A feed with its display name (the user's name for it, else its own title) and how many articles
// the reading list shows from it that are still unread.
export type FeedWithStats = Feed & { displayName: string; unreadCount: number };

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

// The Feeds tab's list: every followed feed with its unread count, by display name (case and
// accents ignored), then by id.
export async function listFeedsWithStats(): Promise<FeedWithStats[]> {
  const feeds = await (await feedRepo()).list();
  const counts = await (await articleRepo()).unreadCountsByFeed();
  return feeds
    .map((feed) => ({
      ...feed,
      displayName: feed.customTitle ?? feed.title,
      unreadCount: counts.get(feed.id) ?? 0,
    }))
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

// Validates the new URL by fetching it, like a new feed, before the feed is pointed at it.
export async function changeFeedUrlById(
  id: number,
  input: string,
  options?: AddFeedOptions,
): Promise<ChangeFeedUrlResult> {
  return changeFeedUrl(
    id,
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

// An empty or blank name shows the feed's own title again.
export async function renameFeedById(id: number, name: string): Promise<void> {
  await renameFeed(id, name, { feeds: await feedRepo() });
}

// "Always fetch full article": new articles from the feed's later refreshes are prefetched.
export async function setFeedFullArticle(id: number, on: boolean): Promise<void> {
  await (await feedRepo()).setFullArticle(id, on);
}

// Recomputes the suggested source country of every feed whose country the user has not chosen.
export async function applyFeedSuggestions(): Promise<void> {
  await applySuggestedCountries(await feedRepo());
}

// The user's choice of source country (an ISO 3166-1 alpha-2 code), or null for no country. Only
// articles analyzed afterwards are sent with it (D-09).
export async function setFeedSourceCountry(id: number, code: string | null): Promise<void> {
  await (await feedRepo()).setSourceCountry(id, code);
}

export async function removeFeedById(id: number): Promise<'removed' | 'missing'> {
  return removeFeed(id, { feeds: await feedRepo(), now: Date.now });
}

export async function refreshFeedById(feedId: number): Promise<RefreshFeedResult> {
  return refreshFeed(feedId, {
    http,
    feeds: await feedRepo(),
    now: Date.now,
    prefetch: (ids) => enqueuePrefetchById(ids),
  });
}

// Refreshes every followed feed, after clearing what removed feeds left behind. A call made while a
// refresh runs gets that refresh's result. A run that went online records its time, even when some
// feeds failed.
export const refreshAllFeeds: () => Promise<RefreshAllResult> = singleFlight(async () => {
  const feeds = await feedRepo();
  try {
    await feeds.pruneRemovedFeeds();
  } catch {
    // A failed cleanup never stops the refresh; the next one tries again.
  }
  const result = await refreshAll({
    http,
    feeds,
    now: Date.now,
    isOnline,
    prefetch: (ids) => enqueuePrefetchById(ids),
  });
  if (result.kind === 'done') {
    await setLastRefreshAt(Date.now());
  }
  return result;
});

// True when the last completed refresh is more than 15 minutes old, or there is none.
export async function isAutoRefreshDue(): Promise<boolean> {
  return shouldAutoRefresh(await getLastRefreshAt(), Date.now());
}
