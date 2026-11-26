// Fetching and parsing a feed, and turning its items into articles: shared by add and refresh.
import {
  articleIdentityKey,
  type NormalizedFeed,
  type NormalizedItem,
  parseFeedBody,
} from '../../core';
import type { NewArticle } from '../../data/repos/feeds';
import type { HttpPort } from '../../platform/httpPort';

export const FEED_MAX_BYTES = 5 * 1024 * 1024;

export type FetchFeedError = 'network' | 'not-found' | 'too-large' | 'html-page' | 'unparseable';

// A fetched body that turned out to be a web page; `url` is the URL after redirects.
export type FetchedPage = { body: Uint8Array; url: string; contentType: string | null };

export type FetchFeedResult =
  // `url` is the URL after redirects.
  | { kind: 'fetched'; feed: NormalizedFeed; url: string }
  // Carries the page, so the add flow can look for the site's feeds in it.
  | { kind: 'html-page'; page: FetchedPage }
  | { kind: 'http-error'; status: number }
  | { kind: Exclude<FetchFeedError, 'html-page'> };

export function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

export async function fetchFeed(http: HttpPort, url: string): Promise<FetchFeedResult> {
  const response = await http.get(url, { maxBytes: FEED_MAX_BYTES });
  if (!response.ok) {
    return { kind: response.error };
  }
  if (response.status === 404 || response.status === 410) {
    return { kind: 'not-found' };
  }
  if (!isSuccess(response.status)) {
    return { kind: 'http-error', status: response.status };
  }

  const page: FetchedPage = {
    body: response.body,
    url: response.url,
    contentType: response.contentType,
  };
  const parsed = parseFeedBody(page);
  if (!parsed.ok) {
    return parsed.error === 'html-page' ? { kind: 'html-page', page } : { kind: parsed.error };
  }
  return { kind: 'fetched', feed: parsed.feed, url: response.url };
}

export function toNewArticles(items: NormalizedItem[]): NewArticle[] {
  return items.map((item) => ({
    identityKey: articleIdentityKey(item),
    guid: item.guid,
    link: item.link,
    title: item.title,
    author: item.author,
    summary: item.summary,
    content: item.content,
    publishedAt: item.publishedAt,
    imageUrl: item.imageUrl,
  }));
}
