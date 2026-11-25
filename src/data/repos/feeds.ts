// Feeds and the articles saved with them. Only the WebView writes here.
import { eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../database';
import { articleContent, articles, type Feed, feeds } from '../schema';
import { serialized } from '../writeQueue';

export type NewFeed = {
  url: string;
  urlKey: string;
  title: string;
  siteUrl: string | null;
  favicon: string | null;
};

export type NewArticle = {
  identityKey: string;
  guid: string | null;
  link: string | null;
  title: string;
  author: string | null;
  // Raw, unsanitized feed HTML, stored unchanged.
  summary: string | null;
  content: string | null;
  publishedAt: number | null;
};

// What a fetch of a saved feed came to: success with the number of articles it added, or a result
// code (never server text) with the HTTP status for an http-error.
export type FetchOutcome =
  | { ok: true; added: number }
  | { ok: false; error: string; status: number | null };

// Rows per INSERT, so the bound parameters stay under SQLite's historical limit of 999.
const ROWS_PER_INSERT = 50;

function chunks<T>(rows: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    result.push(rows.slice(i, i + ROWS_PER_INSERT));
  }
  return result;
}

// Keeps the first item for each identity key.
function firstPerKey(items: NewArticle[]): NewArticle[] {
  const byKey = new Map<string, NewArticle>();
  for (const item of items) {
    if (!byKey.has(item.identityKey)) {
      byKey.set(item.identityKey, item);
    }
  }
  return [...byKey.values()];
}

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

// Inserts the items whose identity key the feed does not have yet, and content for those only.
// Known articles are never updated, replaced or deleted, so their analysis rows survive.
async function insertArticles(
  tx: Transaction,
  feedId: number,
  items: NewArticle[],
  now: number,
): Promise<number> {
  const known = new Set(
    (
      await tx
        .select({ identityKey: articles.identityKey })
        .from(articles)
        .where(eq(articles.feedId, feedId))
    ).map((row) => row.identityKey),
  );
  const fresh = firstPerKey(items).filter((item) => !known.has(item.identityKey));
  for (const chunk of chunks(fresh)) {
    await tx
      .insert(articles)
      .values(
        chunk.map(({ content: _, ...item }) => ({
          ...item,
          feedId,
          fetchedAt: now,
        })),
      )
      .onConflictDoNothing();
  }

  const withContent = fresh.filter((item) => item.content !== null);
  if (withContent.length > 0) {
    const ids = new Map(
      (
        await tx
          .select({ id: articles.id, identityKey: articles.identityKey })
          .from(articles)
          .where(eq(articles.feedId, feedId))
      ).map((row) => [row.identityKey, row.id]),
    );
    for (const chunk of chunks(withContent)) {
      await tx.insert(articleContent).values(
        chunk.map((item) => {
          const articleId = ids.get(item.identityKey);
          if (articleId === undefined) {
            throw new Error('The inserted article was not found');
          }
          return { articleId, source: 'feed' as const, html: item.content };
        }),
      );
    }
  }
  return fresh.length;
}

export function createFeedRepo(db: AppDatabase) {
  return {
    list(): Promise<Feed[]> {
      return db.select().from(feeds).orderBy(sql`${feeds.title} COLLATE NOCASE`, feeds.id);
    },

    findById(id: number): Promise<Feed | undefined> {
      return db.select().from(feeds).where(eq(feeds.id, id)).get();
    },

    findByUrlKey(urlKey: string): Promise<Feed | undefined> {
      return db.select().from(feeds).where(eq(feeds.urlKey, urlKey)).get();
    },

    // Saves the feed, its articles and their content in one transaction: all or nothing. The add
    // is the feed's first fetch, so it counts for its health.
    insertWithArticles(feed: NewFeed, items: NewArticle[], now: number): Promise<Feed> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          await tx.insert(feeds).values({ ...feed, createdAt: now, lastFetchedAt: now });
          const saved = await tx.select().from(feeds).where(eq(feeds.urlKey, feed.urlKey)).get();
          if (saved === undefined) {
            throw new Error('The inserted feed was not found');
          }

          const added = await insertArticles(tx, saved.id, items, now);
          if (added === 0) {
            return saved;
          }
          await tx.update(feeds).set({ lastNewArticleAt: now }).where(eq(feeds.id, saved.id));
          return { ...saved, lastNewArticleAt: now };
        }),
      );
    },

    // Saves the articles a re-fetch found that the feed does not have yet, in one transaction.
    // Returns how many were added.
    insertNewArticles(feedId: number, items: NewArticle[], now: number): Promise<number> {
      return serialized(db, () => db.transaction((tx) => insertArticles(tx, feedId, items, now)));
    },

    // Records a fetch's outcome on the feed's health columns, and nothing else. A success clears
    // the error and moves last_new_article_at only when it added articles; a failure keeps it.
    recordFetchResult(feedId: number, outcome: FetchOutcome, now: number): Promise<void> {
      const health = outcome.ok
        ? {
            lastFetchedAt: now,
            lastError: null,
            lastErrorStatus: null,
            ...(outcome.added > 0 && { lastNewArticleAt: now }),
          }
        : { lastFetchedAt: now, lastError: outcome.error, lastErrorStatus: outcome.status };
      return serialized(db, async () => {
        await db.update(feeds).set(health).where(eq(feeds.id, feedId));
      });
    },
  };
}

export type FeedRepo = ReturnType<typeof createFeedRepo>;
