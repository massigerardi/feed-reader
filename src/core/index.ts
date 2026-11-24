// Pure-TS entry point. Must bundle and run without DOM globals (npm run check:core).
export { decodeFeedBody } from './feed/decode';
export {
  COMMON_FEED_PATHS,
  dedupeCandidates,
  type FeedCandidate,
  type FeedLinkType,
  feedTypeFromMime,
} from './feed/discovery';
export { type FaviconType, sniffFaviconType } from './feed/favicon';
export { articleIdentityKey } from './feed/identity';
export {
  type ParseFeedError,
  type ParseFeedInput,
  type ParseFeedResult,
  parseFeedBody,
} from './feed/parse';
export { feedUrlKey, normalizeFeedInput } from './feed/url';
export type { FeedFormat, NormalizedFeed, NormalizedItem } from './model/feed';
