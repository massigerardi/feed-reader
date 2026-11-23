// Feed actions for the UI, wired to the platform adapters and the shared app database.
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import { http } from '../../platform/http';
import { appDatabase } from '../database';
import { type AddFeedResult, addFeed } from './addFeed';
import { type RefreshFeedResult, refreshFeed } from './refreshFeed';

export type { AddFeedError, AddFeedResult } from './addFeed';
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

export async function addFeedByUrl(input: string): Promise<AddFeedResult> {
  return addFeed(input, { http, feeds: await feedRepo(), now: Date.now });
}

export async function refreshFeedById(feedId: number): Promise<RefreshFeedResult> {
  return refreshFeed(feedId, { http, feeds: await feedRepo(), now: Date.now });
}
