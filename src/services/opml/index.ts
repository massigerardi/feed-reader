// OPML import for the UI, wired to the feed repository on the shared app database.
import { createFeedRepo, type FeedRepo } from '../../data/repos/feeds';
import { appDatabase } from '../database';
import { type ImportOpmlResult, importOpml } from './importOpml';

export type { ImportOpmlResult } from './importOpml';

let repo: Promise<FeedRepo> | null = null;

function feedRepo(): Promise<FeedRepo> {
  repo ??= appDatabase().then(createFeedRepo);
  return repo;
}

export async function importOpmlFile(bytes: Uint8Array): Promise<ImportOpmlResult> {
  return importOpml(bytes, { feeds: await feedRepo(), now: Date.now });
}
