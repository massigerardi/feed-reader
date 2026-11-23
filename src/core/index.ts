// Pure-TS entry point. Must bundle and run without DOM globals (npm run check:core).
export { decodeFeedBody } from './feed/decode';
export {
  type ParseFeedError,
  type ParseFeedInput,
  type ParseFeedResult,
  parseFeedBody,
} from './feed/parse';
export type { FeedFormat, NormalizedFeed, NormalizedItem } from './model/feed';
