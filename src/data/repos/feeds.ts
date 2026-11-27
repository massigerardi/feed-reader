// Feeds and the articles saved with them. Only the WebView writes here. A removed feed whose saved
// articles remain is a tombstone (removed_at set): the finders here never return it.
import { and, eq, inArray, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import type { AppDatabase } from '../database';
import { articleContent, articles, type Feed, feeds } from '../schema';
import { serialized } from '../writeQueue';

export type NewFeed = {
  url: string;
  urlKey: string;
  title: string;
  siteUrl: string | null;
  favicon: string | null;
  // The feed's language tag; an OPML import has none.
  language?: string | null;
  // The suggested source country, saved as a suggestion (not chosen).
  sourceCountry?: string | null;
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
  // The article's image (absolute http(s)), stored once at insert and never updated.
  imageUrl: string | null;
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
// Returns the ids of the inserted articles, in insertion order.
async function insertArticles(
  tx: Transaction,
  feedId: number,
  items: NewArticle[],
  now: number,
): Promise<number[]> {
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
  if (fresh.length === 0) {
    return [];
  }

  const ids = new Map(
    (
      await tx
        .select({ id: articles.id, identityKey: articles.identityKey })
        .from(articles)
        .where(eq(articles.feedId, feedId))
    ).map((row) => [row.identityKey, row.id]),
  );
  const idOf = (item: NewArticle): number => {
    const articleId = ids.get(item.identityKey);
    if (articleId === undefined) {
      throw new Error('The inserted article was not found');
    }
    return articleId;
  };
  for (const chunk of chunks(fresh.filter((item) => item.content !== null))) {
    await tx.insert(articleContent).values(
      chunk.map((item) => ({
        articleId: idOf(item),
        source: 'feed' as const,
        html: item.content,
      })),
    );
  }
  return fresh.map(idOf);
}

// Followed feeds: not removed.
const active = isNull(feeds.removedAt);

export function createFeedRepo(db: AppDatabase) {
  // Saves the articles a re-fetch found that the feed does not have yet, in one transaction.
  // Returns their ids in insertion order, or null, adding nothing, when the feed is no longer
  // followed (a refresh that raced its removal).
  const insertNewArticleIds = (
    feedId: number,
    items: NewArticle[],
    now: number,
  ): Promise<number[] | null> =>
    serialized(db, () =>
      db.transaction(async (tx) => {
        const feed = await tx
          .select({ id: feeds.id })
          .from(feeds)
          .where(and(eq(feeds.id, feedId), active))
          .get();
        return feed === undefined ? null : insertArticles(tx, feedId, items, now);
      }),
    );

  return {
    // Followed feeds by display name.
    list(): Promise<Feed[]> {
      return db
        .select()
        .from(feeds)
        .where(active)
        .orderBy(sql`COALESCE(${feeds.customTitle}, ${feeds.title}) COLLATE NOCASE`, feeds.id);
    },

    findById(id: number): Promise<Feed | undefined> {
      return db
        .select()
        .from(feeds)
        .where(and(eq(feeds.id, id), active))
        .get();
    },

    findByUrlKey(urlKey: string): Promise<Feed | undefined> {
      return db
        .select()
        .from(feeds)
        .where(and(eq(feeds.urlKey, urlKey), active))
        .get();
    },

    // Saves the feed, its articles and their content in one transaction: all or nothing. The add
    // is the feed's first fetch, so it counts for its health. Its source country is a suggestion.
    insertWithArticles(feed: NewFeed, items: NewArticle[], now: number): Promise<Feed> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          await tx.insert(feeds).values({ ...feed, createdAt: now, lastFetchedAt: now });
          const saved = await tx.select().from(feeds).where(eq(feeds.urlKey, feed.urlKey)).get();
          if (saved === undefined) {
            throw new Error('The inserted feed was not found');
          }

          const added = await insertArticles(tx, saved.id, items, now);
          if (added.length === 0) {
            return saved;
          }
          await tx.update(feeds).set({ lastNewArticleAt: now }).where(eq(feeds.id, saved.id));
          return { ...saved, lastNewArticleAt: now };
        }),
      );
    },

    // Saves imported feeds, unfetched and without articles, in one transaction: all or nothing.
    // The favicon is always null, whatever the input; the first refresh fills it. Their source
    // countries are suggestions. Returns how many were saved.
    insertFeeds(newFeeds: NewFeed[], now: number): Promise<number> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          for (const chunk of chunks(newFeeds)) {
            await tx
              .insert(feeds)
              .values(chunk.map((feed) => ({ ...feed, favicon: null, createdAt: now })));
          }
          return newFeeds.length;
        }),
      );
    },

    // Fills the favicon and site URL of a followed feed where they are still NULL; a stored value
    // is never overwritten.
    fillMissingMetadata(
      id: number,
      { favicon, siteUrl }: { favicon: string | null; siteUrl: string | null },
    ): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({
            favicon: sql`COALESCE(${feeds.favicon}, ${favicon})`,
            siteUrl: sql`COALESCE(${feeds.siteUrl}, ${siteUrl})`,
          })
          .where(and(eq(feeds.id, id), active));
      });
    },

    // Fills the language of a followed feed while it is still NULL; a stored one is kept.
    fillLanguage(id: number, language: string | null): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ language: sql`COALESCE(${feeds.language}, ${language})` })
          .where(and(eq(feeds.id, id), active));
      });
    },

    // Stores the app's suggested source country of a followed feed, unless the user chose one.
    setSuggestedCountry(id: number, code: string | null): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ sourceCountry: code })
          .where(and(eq(feeds.id, id), active, eq(feeds.sourceCountryChosen, false)));
      });
    },

    // The user's choice of source country, or null for no country, which no suggestion overwrites.
    // Articles and their results are untouched: only later analyses use it (D-09).
    setSourceCountry(id: number, code: string | null): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ sourceCountry: code, sourceCountryChosen: true })
          .where(and(eq(feeds.id, id), active));
      });
    },

    insertNewArticleIds,

    // insertNewArticleIds, counting the articles it added.
    async insertNewArticles(
      feedId: number,
      items: NewArticle[],
      now: number,
    ): Promise<number | null> {
      return (await insertNewArticleIds(feedId, items, now))?.length ?? null;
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

    // The user's name for the feed, or null to show the feed's own title again.
    setCustomTitle(id: number, title: string | null): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ customTitle: title })
          .where(and(eq(feeds.id, id), active));
      });
    },

    // "Always fetch full article" on or off. Only that column changes.
    setFullArticle(id: number, on: boolean): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ fullArticle: on })
          .where(and(eq(feeds.id, id), active));
      });
    },

    // Points the feed at another URL. Only the URL, its key and the language, the new feed's, change.
    updateFeedUrl(
      id: number,
      { url, urlKey, language }: { url: string; urlKey: string; language: string | null },
    ): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(feeds)
          .set({ url, urlKey, language })
          .where(and(eq(feeds.id, id), active));
      });
    },

    // Removes a followed feed in one transaction: its unsaved articles go (their content and
    // analysis rows cascade with them). When saved ones remain, the row stays as a tombstone for
    // them, with a url_key no feed URL can have ('#' never appears in a feedUrlKey), so the same
    // URL can be added again; otherwise the row goes too. 'missing' when no followed feed has the id.
    removeFeed(id: number, now: number): Promise<'removed' | 'missing'> {
      return serialized(db, () =>
        db.transaction(async (tx): Promise<'removed' | 'missing'> => {
          const feed = await tx
            .select({ id: feeds.id })
            .from(feeds)
            .where(and(eq(feeds.id, id), active))
            .get();
          if (feed === undefined) {
            return 'missing';
          }
          await tx
            .delete(articles)
            .where(and(eq(articles.feedId, id), eq(articles.isStarred, false)));
          const saved = await tx
            .select({ id: articles.id })
            .from(articles)
            .where(eq(articles.feedId, id))
            .limit(1)
            .get();
          if (saved === undefined) {
            await tx.delete(feeds).where(eq(feeds.id, id));
          } else {
            await tx
              .update(feeds)
              .set({ removedAt: now, urlKey: `#removed:${id}` })
              .where(eq(feeds.id, id));
          }
          return 'removed';
        }),
      );
    },

    // Clears what removed feeds no longer need: articles unsaved since their feed was removed,
    // then the tombstones left with no articles.
    pruneRemovedFeeds(): Promise<void> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const removed = tx.select({ id: feeds.id }).from(feeds).where(isNotNull(feeds.removedAt));
          await tx
            .delete(articles)
            .where(and(inArray(articles.feedId, removed), eq(articles.isStarred, false)));
          await tx
            .delete(feeds)
            .where(
              and(
                isNotNull(feeds.removedAt),
                notExists(
                  tx.select({ one: sql`1` }).from(articles).where(eq(articles.feedId, feeds.id)),
                ),
              ),
            );
        }),
      );
    },
  };
}

export type FeedRepo = ReturnType<typeof createFeedRepo>;
