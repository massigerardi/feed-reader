// Imports the feeds an OPML file lists (D-21): flattened, de-duplicated against the followed feeds
// and within the file, and saved at once without fetching any of them. Their favicons and languages
// come with their first refresh; their source country is suggested from their addresses only.
// Returns result codes and counts; the UI maps them to catalog strings.
import { feedUrlKey, parseOpmlFeeds, suggestCountry } from '../../core';
import type { FeedRepo, NewFeed } from '../../data/repos/feeds';

export type ImportOpmlResult =
  | { kind: 'imported'; added: number; duplicates: number; invalid: number }
  | { kind: 'unreadable' }
  | { kind: 'empty' }
  | { kind: 'too-large' };

export type ImportOpmlDeps = {
  feeds: FeedRepo;
  now: () => number;
};

// A database error is thrown, with nothing saved.
export async function importOpml(
  bytes: Uint8Array,
  deps: ImportOpmlDeps,
): Promise<ImportOpmlResult> {
  const parsed = parseOpmlFeeds(bytes);
  if (!parsed.ok) {
    return { kind: parsed.error };
  }

  const seen = new Set((await deps.feeds.list()).map((feed) => feed.urlKey));
  const newFeeds: NewFeed[] = [];
  let duplicates = 0;
  for (const entry of parsed.entries) {
    const urlKey = feedUrlKey(entry.url);
    if (seen.has(urlKey)) {
      duplicates += 1;
      continue;
    }
    seen.add(urlKey);
    newFeeds.push({
      url: entry.url,
      urlKey,
      title: entry.title ?? new URL(entry.url).hostname,
      siteUrl: entry.siteUrl,
      favicon: null,
      sourceCountry: suggestCountry({ url: entry.url, siteUrl: entry.siteUrl, language: null }),
    });
  }

  const added = await deps.feeds.insertFeeds(newFeeds, deps.now());
  return { kind: 'imported', added, duplicates, invalid: parsed.invalid };
}
