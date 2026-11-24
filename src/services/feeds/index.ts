// Feed actions for the UI, wired to the platform adapters and the shared app database.
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import { http } from '../../platform/http';
import { isOnline } from '../../platform/network';
import { appDatabase } from '../database';
import { type AddFeedOptions, type AddFeedResult, addFeed } from './addFeed';
import { discoverFeeds, extractFeedLinks } from './discoverFeeds';
import { type RefreshAllResult, refreshAll, singleFlight } from './refreshAll';
import { type RefreshFeedResult, refreshFeed } from './refreshFeed';

export type { FeedCandidate } from '../../core';
export type { AddFeedError, AddFeedOptions, AddFeedResult } from './addFeed';
export type { RefreshAllResult } from './refreshAll';
export type { RefreshFeedError, RefreshFeedResult } from './refreshFeed';
export type { Feed };

let repo: Promise<FeedRepo> | null = null;

function feedRepo(): Promise<FeedRepo> {
  repo ??= appDatabase().then(createFeedRepo);
  return repo;
}

export async function listFeeds(): Promise<Feed[]> {
  return (await feedRepo()).list();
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

// Refreshes every saved feed. A call made while a refresh runs gets that refresh's result.
export const refreshAllFeeds: () => Promise<RefreshAllResult> = singleFlight(async () =>
  refreshAll({ http, feeds: await feedRepo(), now: Date.now, isOnline }),
);
