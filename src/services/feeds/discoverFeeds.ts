// Feed autodiscovery for a web page: its <link rel="alternate"> feeds first, then common feed
// paths on its origin. Returns candidates only; the add flow validates the one the user picks.
import {
  COMMON_FEED_PATHS,
  decodeFeedBody,
  dedupeCandidates,
  type FeedCandidate,
  feedTypeFromMime,
} from '../../core';
import type { HttpPort } from '../../platform/httpPort';
import { type FetchedPage, fetchFeed } from './fetchFeed';

const PROBE_CONCURRENCY = 2;

export type DiscoverFeedsDeps = {
  http: HttpPort;
  extractLinks: (html: string, pageUrl: string) => FeedCandidate[];
};

// An absolute http(s) URL for href, or null.
function httpUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// The feed links a page declares, in document order. The parsed document is never attached to the
// live DOM, so nothing in it runs or loads; only link attributes are read.
export function extractFeedLinks(html: string, pageUrl: string): FeedCandidate[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const candidates: FeedCandidate[] = [];
  for (const link of doc.querySelectorAll('link[href]')) {
    const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
    const type = feedTypeFromMime(link.getAttribute('type'));
    const url = httpUrl(link.getAttribute('href') ?? '', pageUrl);
    if (!rel.includes('alternate') || type === null || url === null) {
      continue;
    }
    const title = link.getAttribute('title')?.trim() || null;
    candidates.push({ url, title, type });
  }
  return candidates;
}

async function probe(http: HttpPort, url: string): Promise<FeedCandidate | null> {
  const fetched = await fetchFeed(http, url);
  return fetched.kind === 'fetched'
    ? { url, title: fetched.feed.title, type: fetched.feed.format }
    : null;
}

// Probes every URL with at most PROBE_CONCURRENCY requests in flight; results keep the URL order.
async function probeAll(http: HttpPort, urls: string[]): Promise<(FeedCandidate | null)[]> {
  const results: (FeedCandidate | null)[] = urls.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const index = next++;
      results[index] = await probe(http, urls[index]);
    }
  };
  await Promise.all(Array.from({ length: PROBE_CONCURRENCY }, worker));
  return results;
}

export async function discoverFeeds(
  page: FetchedPage,
  deps: DiscoverFeedsDeps,
): Promise<FeedCandidate[]> {
  const text = decodeFeedBody(page.body, page.contentType);
  const links = dedupeCandidates(deps.extractLinks(text, page.url));
  if (links.length > 0) {
    return links;
  }
  const origin = new URL(page.url).origin;
  const found = await probeAll(
    deps.http,
    COMMON_FEED_PATHS.map((path) => new URL(path, origin).href),
  );
  return dedupeCandidates(found.filter((candidate) => candidate !== null));
}
