// Drizzle schema. Change it, then run `npm run db:generate` for a new forward-only migration.
import { index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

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
  },
  (table) => [
    unique().on(table.feedId, table.identityKey),
    index('idx_articles_published_at').on(table.publishedAt),
  ],
);

// Large article bodies, kept out of the list rows.
export const articleContent = sqliteTable('article_content', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  source: text('source', { enum: ['feed'] }).notNull(),
  // Untrusted raw HTML from the feed. Any render path (the reader view, READ-01) must
  // sanitize it with DOMPurify first.
  html: text('html'),
});

export type Feed = typeof feeds.$inferSelect;
