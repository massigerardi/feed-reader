// Drizzle schema. Change it, then run `npm run db:generate` for a new forward-only migration.
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';

export const feeds = sqliteTable('feeds', {
  id: integer('id').primaryKey(),
  // The normalized URL the user entered; feeds are fetched from it.
  url: text('url').notNull(),
  // feedUrlKey(url): duplicate detection ignores scheme, host case and trailing slashes.
  urlKey: text('url_key').notNull().unique(),
  title: text('title').notNull(),
  siteUrl: text('site_url'),
  // A data: URI, or null when the site has no usable favicon.
  favicon: text('favicon'),
  createdAt: integer('created_at').notNull(),
  // Health, written only by recordFetchResult and insertWithArticles. When the last fetch was
  // attempted (ms epoch), null before the first one.
  lastFetchedAt: integer('last_fetched_at'),
  // The last fetch's result code (a refresh error kind, never server text), null after a success.
  lastError: text('last_error'),
  // The HTTP status for an http-error, else null.
  lastErrorStatus: integer('last_error_status'),
  // When a fetch last added at least one article (ms epoch).
  lastNewArticleAt: integer('last_new_article_at'),
  // The name the user gave the feed in Feed settings, null to show its own title. The display name
  // is COALESCE(custom_title, title).
  customTitle: text('custom_title'),
  // When the user removed the feed (ms epoch), null while it is followed. A removed feed's row is a
  // tombstone kept for its saved articles, with url_key '#removed:<id>'; no list but Saved shows it.
  removedAt: integer('removed_at'),
  // "Always fetch full article", set in Feed settings: each refresh prefetches and extracts the
  // pages of the articles it adds, so they are ready to read offline.
  fullArticle: integer('full_article', { mode: 'boolean' }).notNull().default(false),
  // The feed's language tag as the feed states it, null when it states none. Written by the add
  // (insertWithArticles), filled by a refresh while NULL (fillLanguage) and replaced on a URL change
  // (updateFeedUrl). An OPML import saves none.
  language: text('language'),
  // The feed's source country (D-06), an ISO 3166-1 alpha-2 code, or null for no country (an
  // international outlet, D-07). Sent with the feed's articles for analysis. While
  // source_country_chosen is false it is the app's suggestion, written by the add and import
  // (insertWithArticles, insertFeeds) and recomputed by setSuggestedCountry; once the user picks a
  // value in Feed settings (setSourceCountry), no suggestion overwrites it.
  sourceCountry: text('source_country'),
  // True once the user chose source_country, including no country. Set only by setSourceCountry.
  sourceCountryChosen: integer('source_country_chosen', { mode: 'boolean' })
    .notNull()
    .default(false),
});

export const articles = sqliteTable(
  'articles',
  {
    id: integer('id').primaryKey(),
    feedId: integer('feed_id')
      .notNull()
      .references(() => feeds.id, { onDelete: 'cascade' }),
    // articleIdentityKey(item): guid, else link, else title and date.
    identityKey: text('identity_key').notNull(),
    // Raw feed text, never a URL.
    guid: text('guid'),
    link: text('link'),
    title: text('title').notNull(),
    author: text('author'),
    // Untrusted raw HTML from the feed. Any render path (the reader view, READ-01) must
    // sanitize it with DOMPurify first.
    summary: text('summary'),
    publishedAt: integer('published_at'),
    fetchedAt: integer('fetched_at').notNull(),
    isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
    // When the article was marked read (ms epoch), null while unread.
    readAt: integer('read_at'),
    isStarred: integer('is_starred', { mode: 'boolean' }).notNull().default(false),
    // When the article was saved (ms epoch), null while not saved.
    starredAt: integer('starred_at'),
    // The article's image from the feed (absolute http(s)), the list thumbnail's source (LIST-02).
    imageUrl: text('image_url'),
  },
  (table) => [
    unique().on(table.feedId, table.identityKey),
    index('idx_articles_published_at').on(table.publishedAt),
    // The reading-list sort key and its tie-breaker; queries must repeat this exact expression.
    // drizzle-kit mis-quotes expression indexes, so its migration (0002) is hand-written.
    index('idx_articles_sort_key').on(
      sql`COALESCE(${table.publishedAt}, ${table.fetchedAt})`,
      table.id,
    ),
    // The same sort key over saved articles only, for the Saved view. Its queries must write
    // is_starred = 1 as a literal, so SQLite can match the partial index. Hand-written (0005).
    index('idx_articles_starred_sort_key')
      .on(sql`COALESCE(${table.publishedAt}, ${table.fetchedAt})`, table.id)
      .where(sql`${table.isStarred} = 1`),
    // The same sort key within one feed, for a feed's list (LIST-07). Hand-written (0007).
    index('idx_articles_feed_sort_key').on(
      table.feedId,
      sql`COALESCE(${table.publishedAt}, ${table.fetchedAt})`,
      table.id,
    ),
    // Same-link lookups of the analysis repository (reuseByLink, pendingTwins, AI-06).
    index('idx_articles_link').on(table.link),
  ],
);

// Large article bodies, kept out of the list rows.
export const articleContent = sqliteTable('article_content', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  // feed: inserted by ingest from the feed's content. extracted: the article page's text, found by
  // Readability. failed: the page could not be extracted; html keeps the feed's content, if any.
  source: text('source', { enum: ['feed', 'extracted', 'failed'] }).notNull(),
  // Untrusted raw HTML from the feed or the article page. Any render path (the reader view,
  // READ-01) must sanitize it with DOMPurify first.
  html: text('html'),
  // When the page was extracted or failed to be (ms epoch), null for feed content.
  extractedAt: integer('extracted_at'),
});

// The AI category result for an article, stamped with the provider, model and versions that made it.
// No row means the article is pending analysis.
export const articleClassification = sqliteTable('article_classification', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  categoryKey: text('category_key'),
  confidence: real('confidence'),
  detectedLang: text('detected_lang'),
  providerId: text('provider_id').notNull(),
  modelId: text('model_id').notNull(),
  promptVersion: integer('prompt_version').notNull(),
  taxonomyVersion: integer('taxonomy_version').notNull(),
  analyzedAt: integer('analyzed_at').notNull(),
  // The country code sent with the article (null when none was), written with the result by the
  // analysis repository's saveResults. A later change of the feed's country leaves it as it was (D-09).
  sourceCountry: text('source_country'),
});

// The user's free-text exclusion criteria; deleted ones keep their row with deleted_at set.
export const criteria = sqliteTable('criteria', {
  id: integer('id').primaryKey(),
  text: text('text').notNull(),
  enabled: integer('enabled').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  deletedAt: integer('deleted_at'),
});

// One AI verdict per article and criterion: whether the article matches it, and why.
export const criterionMatches = sqliteTable(
  'criterion_matches',
  {
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    criterionId: integer('criterion_id')
      .notNull()
      .references(() => criteria.id),
    matched: integer('matched').notNull(),
    reason: text('reason'),
    providerId: text('provider_id').notNull(),
    modelId: text('model_id').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    evaluatedAt: integer('evaluated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.criterionId] })],
);

// Retry and backoff tracking for analysis; not a queue, pending work is derived.
export const analysisState = sqliteTable('analysis_state', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: integer('next_attempt_at'),
  lastError: text('last_error'),
  skippedReason: text('skipped_reason'),
});

// The user's manual show/hide or category choice for an article, which wins over the AI's.
export const articleOverride = sqliteTable('article_override', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  visibility: text('visibility'),
  categoryKey: text('category_key'),
  createdAt: integer('created_at').notNull(),
});

// Article images fetched on request, kept so they render offline. Shared by every article that
// shows the same URL; least-recently-used rows are evicted beyond a size cap.
export const imageCache = sqliteTable(
  'image_cache',
  {
    url: text('url').notNull(),
    // full: a reader image. thumb: a list thumbnail (LIST-02).
    kind: text('kind', { enum: ['full', 'thumb'] }).notNull(),
    // A data:image/... URI, null when the image failed.
    dataUri: text('data_uri'),
    // The data: URI's length, which the size cap counts; 0 for a failure.
    bytes: integer('bytes').notNull().default(0),
    // failed: an HTTP error, too large or not a supported image; tried again only on request.
    status: text('status', { enum: ['ok', 'failed'] }).notNull(),
    fetchedAt: integer('fetched_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.url, table.kind] }),
    index('idx_image_cache_last_used').on(table.lastUsedAt),
  ],
);

// What analysis spent, per device-local day and provider (SET-05). Written only by the usage
// repository: every request reserves its estimate within the daily cap (SET-06) before it is sent and
// settles it on that same day.
export const usageLedger = sqliteTable(
  'usage_ledger',
  {
    // The device-local date, YYYY-MM-DD (localDay). Part of the key: set when reserve or addArticles
    // creates the row.
    day: text('day').notNull(),
    // Part of the key, set when reserve or addArticles creates the row: reserve passes the provider
    // the request goes to, addArticles the one the copies are counted under.
    providerId: text('provider_id').notNull(),
    // Real input and output tokens a reply reported: added by settle (actual).
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    // Estimates booked by reserve for requests in flight, or whose real count never arrived; removed by
    // settle (actual, release), kept by settle (keep).
    reservedTokens: integer('reserved_tokens').notNull().default(0),
    // Requests sent: added by reserve.
    requests: integer('requests').notNull().default(0),
    // Article results stored: added by settle and, for copies by link, addArticles.
    articles: integer('articles').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.providerId] })],
);

export type Feed = typeof feeds.$inferSelect;
