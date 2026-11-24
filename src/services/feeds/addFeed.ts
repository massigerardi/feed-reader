// Adds a feed by URL: validate by fetching and parsing, then save it with its articles at once.
// Returns result codes; the UI maps them to catalog strings.
import { type FeedCandidate, feedUrlKey, normalizeFeedInput, sniffFaviconType } from '../../core';
import type { FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import type { HttpPort } from '../../platform/httpPort';
import { FEED_MAX_BYTES, type FetchedPage, fetchFeed, isSuccess, toNewArticles } from './fetchFeed';

export { FEED_MAX_BYTES };
export const FAVICON_MAX_BYTES = 100 * 1024;

export type AddFeedError =
  | 'invalid-url'
  | 'network'
  | 'not-found'
  | 'too-large'
  | 'no-feed-found'
  | 'unparseable'
  | 'save-failed';

export type AddFeedResult =
  | { kind: 'added'; feed: Feed }
  | { kind: 'already-following'; feedId: number }
  // Several feeds were found on a web page; nothing is saved until the user picks one.
  | { kind: 'candidates'; site: string; feeds: FeedCandidate[] }
  | { kind: 'http-error'; status: number }
  | { kind: AddFeedError };

export type AddFeedDeps = {
  http: HttpPort;
  feeds: FeedRepo;
  now: () => number;
  discover: (page: FetchedPage) => Promise<FeedCandidate[]>;
};

// `discover: false` adds the URL only as a feed, so a picked candidate never starts another round.
export type AddFeedOptions = { discover: boolean };

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// /favicon.ico on the page's origin as a data: URI, or null. Never blocks adding the feed.
async function fetchFavicon(http: HttpPort, pageUrl: string): Promise<string | null> {
  const response = await http.get(new URL('/favicon.ico', pageUrl).href, {
    maxBytes: FAVICON_MAX_BYTES,
  });
  if (!response.ok || !isSuccess(response.status)) {
    return null;
  }
  const type = sniffFaviconType(response.body);
  return type === null ? null : `data:${type};base64,${bytesToBase64(response.body)}`;
}

// A web page instead of a feed: none found is an error, one is added as if typed, several are
// returned for the user to choose from.
async function addFromPage(page: FetchedPage, deps: AddFeedDeps): Promise<AddFeedResult> {
  const feeds = await deps.discover(page);
  if (feeds.length === 0) {
    return { kind: 'no-feed-found' };
  }
  if (feeds.length === 1) {
    return addFeed(feeds[0].url, deps, { discover: false });
  }
  return { kind: 'candidates', site: new URL(page.url).host, feeds };
}

export async function addFeed(
  input: string,
  deps: AddFeedDeps,
  options: AddFeedOptions = { discover: true },
): Promise<AddFeedResult> {
  const url = normalizeFeedInput(input);
  if (url === null) {
    return { kind: 'invalid-url' };
  }
  const urlKey = feedUrlKey(url);
  const existing = await deps.feeds.findByUrlKey(urlKey);
  if (existing !== undefined) {
    return { kind: 'already-following', feedId: existing.id };
  }

  const fetched = await fetchFeed(deps.http, url);
  if (fetched.kind === 'html-page') {
    return options.discover ? addFromPage(fetched.page, deps) : { kind: 'no-feed-found' };
  }
  if (fetched.kind !== 'fetched') {
    return fetched;
  }
  const { feed } = fetched;
  const favicon = await fetchFavicon(deps.http, feed.siteUrl ?? fetched.url);

  try {
    const saved = await deps.feeds.insertWithArticles(
      {
        url,
        urlKey,
        title: feed.title ?? new URL(url).hostname,
        siteUrl: feed.siteUrl,
        favicon,
      },
      toNewArticles(feed.items),
      deps.now(),
    );
    return { kind: 'added', feed: saved };
  } catch {
    return { kind: 'save-failed' };
  }
}
