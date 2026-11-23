// Feed actions for the UI, wired to the platform adapters. The database opens and migrates once,
// before the first query.
import { migrate } from '../../data/migrate';
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import { openDatabase } from '../../platform/db';
import { http } from '../../platform/http';
import { type AddFeedResult, addFeed } from './addFeed';
import { type RefreshFeedResult, refreshFeed } from './refreshFeed';

export type { AddFeedError, AddFeedResult } from './addFeed';
export type { RefreshFeedError, RefreshFeedResult } from './refreshFeed';
export type { Feed };

let repo: Promise<FeedRepo> | null = null;

function feedRepo(): Promise<FeedRepo> {
  repo ??= openDatabase().then(async (db) => {
    await migrate(db);
    return createFeedRepo(db);
  });
  return repo;
}

export async function listFeeds(): Promise<Feed[]> {
  return (await feedRepo()).list();
}

export async function addFeedByUrl(input: string): Promise<AddFeedResult> {
  return addFeed(input, { http, feeds: await feedRepo(), now: Date.now });
}

export async function refreshFeedById(feedId: number): Promise<RefreshFeedResult> {
  return refreshFeed(feedId, { http, feeds: await feedRepo(), now: Date.now });
}
