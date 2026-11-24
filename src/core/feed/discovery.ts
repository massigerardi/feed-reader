// Feed autodiscovery helpers shared by the link extractor and the common-path probes.
import { feedUrlKey } from './url';

export type FeedLinkType = 'rss' | 'atom' | 'rdf' | 'unknown';

export type FeedCandidate = { url: string; title: string | null; type: FeedLinkType };

// JSON Feed types are left out on purpose: the parser reads RSS, Atom and RDF only.
const FEED_LINK_TYPES = new Map<string, FeedLinkType>([
  ['application/rss+xml', 'rss'],
  ['application/atom+xml', 'atom'],
  ['application/rdf+xml', 'rdf'],
  ['application/xml', 'unknown'],
  ['text/xml', 'unknown'],
]);

// Paths probed on a site's origin when its page declares no feed link, in this order.
export const COMMON_FEED_PATHS = [
  '/feed',
  '/rss',
  '/feed.xml',
  '/rss.xml',
  '/atom.xml',
  '/index.xml',
];

// The feed type a <link type> declares, or null when it is not a feed type we can read.
export function feedTypeFromMime(mime: string | null): FeedLinkType | null {
  if (mime === null) {
    return null;
  }
  return FEED_LINK_TYPES.get(mime.split(';')[0].trim().toLowerCase()) ?? null;
}

// Keeps the first candidate for each feed URL key, in order.
export function dedupeCandidates(list: FeedCandidate[]): FeedCandidate[] {
  const seen = new Set<string>();
  return list.filter((candidate) => {
    const key = feedUrlKey(candidate.url);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
