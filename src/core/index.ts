// Pure-TS entry point. Must bundle and run without DOM globals (npm run check:core).
export {
  estimateTokens,
  maxOutputTokensFor,
  planBatches,
  requestEstimate,
} from './analysis/batching';
export {
  CATEGORY_KEYS,
  type CategoryKey,
  isCategoryKey,
  TAXONOMY_VERSION,
} from './analysis/categories';
export { DEFAULT_DAILY_CAP, MIN_DAILY_CAP } from './analysis/dailyCap';
export { judge } from './analysis/judge';
export {
  type AnalysisPauseState,
  EMPTY_ANALYSIS_PAUSE,
  type PauseReason,
} from './analysis/pause';
export {
  type ArticleInput,
  MAX_LINK_CHARS,
  MAX_TITLE_CHARS,
  type PromptArticle,
  promptLink,
  toPromptInput,
  truncate,
  visibleText,
} from './analysis/payload';
export { PROMPT_VERSION, SYSTEM_PROMPT, userPrompt } from './analysis/prompts';
export {
  type AnalysisItemResult,
  type AnalysisProvider,
  type BatchLimits,
  type BatchOutcome,
  CLOUD_LIMITS,
  CONSENT_VERSION,
  type Connection,
  CUSTOM_LIMITS,
  type FailureKind,
  type JsonMode,
  type ProviderKind,
  type Usage,
  type Verdict,
} from './analysis/provider';
export { Envelope, type ValidatedItems, validateItems, wireJsonSchema } from './analysis/schema';
export {
  COMPLETE_CONTENT_MIN_CHARS,
  CONSENT_WALL_MAX_CHARS,
  CONSENT_WALL_PHRASES,
  EXTRACTION_MIN_CHARS,
  isCompleteFeedContent,
  isUsableExtraction,
  looksLikeConsentWall,
  TRUNCATION_MARKERS,
} from './feed/contentQuality';
export { decodeFeedBody, decodeHtmlBody } from './feed/decode';
export {
  COMMON_FEED_PATHS,
  dedupeCandidates,
  type FeedCandidate,
  type FeedLinkType,
  feedTypeFromMime,
} from './feed/discovery';
export { type FaviconType, sniffFaviconType } from './feed/favicon';
export { articleIdentityKey } from './feed/identity';
export { type ImageType, sniffImageType } from './feed/imageType';
export {
  type ParseFeedError,
  type ParseFeedInput,
  type ParseFeedResult,
  parseFeedBody,
} from './feed/parse';
export { ISO_COUNTRIES, suggestCountry } from './feed/sourceCountry';
export { feedUrlKey, normalizeFeedInput, withoutUserinfo } from './feed/url';
export type { FeedFormat, NormalizedFeed, NormalizedItem } from './model/feed';
export {
  generateOpml,
  OPML_EXPORT_TITLE,
  OPML_MAX_BYTES,
  type OpmlEntry,
  type OpmlExportFeed,
  type ParseOpmlResult,
  parseOpmlFeeds,
} from './opml/opml';
