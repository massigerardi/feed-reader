// Adds a feed by URL: validate by fetching and parsing, then save it with its articles at once.
// Returns result codes; the UI maps them to catalog strings.
import {
  articleIdentityKey,
  feedUrlKey,
  normalizeFeedInput,
  parseFeedBody,
  sniffFaviconType,
} from '../../core';
import type { FeedRepo } from '../../data/repos/feeds';
import type { Feed } from '../../data/schema';
import type { HttpPort } from '../../platform/httpPort';

export const FEED_MAX_BYTES = 5 * 1024 * 1024;
export const FAVICON_MAX_BYTES = 100 * 1024;

export type AddFeedError =
  | 'invalid-url'
  | 'network'
  | 'not-found'
  | 'too-large'
  | 'html-page'
  | 'unparseable'
  | 'save-failed';

export type AddFeedResult =
  | { kind: 'added'; feed: Feed }
  | { kind: 'already-following'; feedId: number }
  | { kind: 'http-error'; status: number }
  | { kind: AddFeedError };

export type AddFeedDeps = {
  http: HttpPort;
  feeds: FeedRepo;
  now: () => number;
};

function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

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

export async function addFeed(input: string, deps: AddFeedDeps): Promise<AddFeedResult> {
  const url = normalizeFeedInput(input);
  if (url === null) {
    return { kind: 'invalid-url' };
  }
  const urlKey = feedUrlKey(url);
  const existing = await deps.feeds.findByUrlKey(urlKey);
  if (existing !== undefined) {
    return { kind: 'already-following', feedId: existing.id };
  }

  const response = await deps.http.get(url, { maxBytes: FEED_MAX_BYTES });
  if (!response.ok) {
    return { kind: response.error };
  }
  if (response.status === 404 || response.status === 410) {
    return { kind: 'not-found' };
  }
  if (!isSuccess(response.status)) {
    return { kind: 'http-error', status: response.status };
  }

  const parsed = parseFeedBody({
    body: response.body,
    url: response.url,
    contentType: response.contentType,
  });
  if (!parsed.ok) {
    return { kind: parsed.error };
  }
  const { feed } = parsed;
  const favicon = await fetchFavicon(deps.http, feed.siteUrl ?? response.url);

  try {
    const saved = await deps.feeds.insertWithArticles(
      {
        url,
        urlKey,
        title: feed.title ?? new URL(url).hostname,
        siteUrl: feed.siteUrl,
        favicon,
      },
      feed.items.map((item) => ({
        identityKey: articleIdentityKey(item),
        guid: item.guid,
        link: item.link,
        title: item.title,
        author: item.author,
        summary: item.summary,
        content: item.content,
        publishedAt: item.publishedAt,
      })),
      deps.now(),
    );
    return { kind: 'added', feed: saved };
  } catch {
    return { kind: 'save-failed' };
  }
}
