// Article queries for the lists. Pages are keyset-paged through idx_articles_sort_key (or, for the
// Saved view, its partial twin idx_articles_starred_sort_key), never loaded whole.
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { CategoryKey } from '../../core';
import type { AppDatabase } from '../database';
import {
  analysisState,
  articleClassification,
  articleContent,
  articleOverride,
  articles,
  criteria,
  criterionMatches,
  feeds,
} from '../schema';
import { serialized } from '../writeQueue';

export type ReadingOrder = 'newest' | 'oldest';

// The list an action applies to: the whole reading list, one feed's articles, the saved ones, or
// the articles analysis put in one category.
export type ArticleView =
  | { kind: 'all' }
  | { kind: 'feed'; feedId: number }
  | { kind: 'saved' }
  | { kind: 'category'; category: CategoryKey };

// The last row of a page; the next page starts after it.
export type ReadingCursor = { sortKey: number; id: number };

export type ReadingListRow = {
  id: number;
  title: string;
  publishedAt: number | null;
  feedTitle: string;
  // COALESCE(published_at, fetched_at): undated articles sort by when they were fetched.
  sortKey: number;
  isRead: boolean;
  isStarred: boolean;
  // The feed's favicon, a data: URI or null.
  feedFavicon: string | null;
  // The thumbnail's source URL, or null when the article has no image.
  imageUrl: string | null;
  // The stored analysis category, or null while the article has none. The UI shows only known keys.
  categoryKey: string | null;
};

// One article with what the reader shows around it. summary and contentHtml are untrusted raw
// feed HTML: sanitize them before rendering.
export type ReaderArticle = {
  id: number;
  feedId: number;
  title: string;
  link: string | null;
  author: string | null;
  summary: string | null;
  publishedAt: number | null;
  fetchedAt: number;
  // COALESCE(published_at, fetched_at), its place in the lists, where Next and Previous start from.
  sortKey: number;
  feedTitle: string;
  feedUrl: string;
  feedFavicon: string | null;
  // The stored body: feed content (content:encoded / Atom content), or the article page's text once
  // extracted. Null when there is neither; a failed extraction keeps the feed content.
  contentHtml: string | null;
  // Where contentHtml came from, null when the article has no content row.
  contentSource: ContentSource | null;
  // When the page was extracted or failed to be (ms epoch), else null.
  extractedAt: number | null;
  isStarred: boolean;
  // The stored category (AI-01), else null; with the attempts and the last error so far, for the
  // reader's category line (AI-05).
  categoryKey: string | null;
  analysisAttempts: number;
  analysisError: string | null;
};

export type ContentSource = 'feed' | 'extracted' | 'failed';

// The outcome of fetching and extracting an article's page. html is null when nothing was extracted.
export type Extraction = {
  source: 'extracted' | 'failed';
  html: string | null;
  extractedAt: number;
};

// Next is the article after the current one in the list order, Previous the one before it.
export type NeighborDirection = 'next' | 'prev';

export type ReadingListPage = {
  rows: ReadingListRow[];
  // Null when this page is the last one.
  next: ReadingCursor | null;
};

// Must match the idx_articles_sort_key expression, so SQLite reads the order from the index.
const sortKey = sql<number>`COALESCE(${articles.publishedAt}, ${articles.fetchedAt})`;

// The feed's name in lists and the reader: the user's name for it, else its own title.
const feedDisplayName = sql<string>`COALESCE(${feeds.customTitle}, ${feeds.title})`;

// Hidden only when filtered: a force_hide override, or a positive verdict for a criterion the user
// still has switched on, without a force_show override. Pending and failed articles stay visible.
function notFiltered(db: AppDatabase) {
  const override = (visibility: 'force_show' | 'force_hide') =>
    db
      .select({ one: sql`1` })
      .from(articleOverride)
      .where(
        and(eq(articleOverride.articleId, articles.id), eq(articleOverride.visibility, visibility)),
      );
  const matchesActiveCriterion = db
    .select({ one: sql`1` })
    .from(criterionMatches)
    .innerJoin(criteria, eq(criteria.id, criterionMatches.criterionId))
    .where(
      and(
        eq(criterionMatches.articleId, articles.id),
        eq(criterionMatches.matched, 1),
        eq(criteria.enabled, 1),
        isNull(criteria.deletedAt),
      ),
    );
  return and(
    notExists(override('force_hide')),
    or(exists(override('force_show')), notExists(matchesActiveCriterion)),
  );
}

// Removed feeds, under their own name so the subquery never reads the feeds row a list joins.
const removedFeeds = alias(feeds, 'removed_feeds');

// Not from a removed feed. A removed feed's row is a tombstone kept for its saved articles, which
// only Saved lists. Checked per row by primary key, so the lists keep their index order.
function ofFollowedFeed(db: AppDatabase) {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(removedFeeds)
      .where(and(eq(removedFeeds.id, articles.feedId), isNotNull(removedFeeds.removedAt))),
  );
}

// The classification a category view checks, under its own name so the subquery never reads the
// row listVisible left-joins.
const viewClassification = alias(articleClassification, 'view_classification');

// The condition for an article to belong to the view. All adds none (undefined). Saved writes its
// 1 as a literal, not a bound parameter, so SQLite can use the partial idx_articles_starred_sort_key.
// A category is a primary-key EXISTS per row, not a join, so the list keeps its sort index order.
function viewPredicate(db: AppDatabase, view: ArticleView) {
  switch (view.kind) {
    case 'all':
      return undefined;
    case 'feed':
      return eq(articles.feedId, view.feedId);
    case 'saved':
      return sql`${articles.isStarred} = 1`;
    case 'category':
      return exists(
        db
          .select({ one: sql`1` })
          .from(viewClassification)
          .where(
            and(
              eq(viewClassification.articleId, articles.id),
              eq(viewClassification.categoryKey, view.category),
            ),
          ),
      );
  }
}

// The rows a list shows after the cursor (null for the first row) in the given order: the view's
// articles, without filtered ones or those of removed feeds and, with unreadOnly, without those read
// before `since`. Saved skips all three. listVisible and neighbor build their WHERE here, so Next/Prev
// walk exactly the rows the list shows.
function listWhere(
  db: AppDatabase,
  visible: SQL | undefined,
  {
    view,
    order,
    cursor,
    unreadOnly,
    since,
  }: {
    view: ArticleView;
    order: ReadingOrder;
    cursor: ReadingCursor | null;
    unreadOnly: boolean;
    since: number;
  },
) {
  // Rows after (sortKey, id) in the list order. Written as a range on the sort key plus a
  // tie-break, not a row value, because SQLite only seeks the expression index for the former.
  const after =
    cursor === null
      ? undefined
      : order === 'newest'
        ? and(
            lte(sortKey, cursor.sortKey),
            or(lt(sortKey, cursor.sortKey), lt(articles.id, cursor.id)),
          )
        : and(
            gte(sortKey, cursor.sortKey),
            or(gt(sortKey, cursor.sortKey), gt(articles.id, cursor.id)),
          );
  const unread = unreadOnly
    ? or(eq(articles.isRead, false), gte(articles.readAt, since))
    : undefined;
  return view.kind === 'saved'
    ? and(viewPredicate(db, view), after)
    : and(visible, viewPredicate(db, view), after, unread);
}

// Ids per UPDATE, so the bound parameters stay under SQLite's historical limit of 999.
const IDS_PER_UPDATE = 500;

function idChunks(ids: number[]): number[][] {
  const result: number[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_UPDATE) {
    result.push(ids.slice(i, i + IDS_PER_UPDATE));
  }
  return result;
}

export function createArticleRepo(db: AppDatabase) {
  // What the All and feed views show: not filtered, and not from a removed feed.
  const visible = and(notFiltered(db), ofFollowedFeed(db));
  return {
    // One page of the view's non-filtered articles, starting after the cursor. With unreadOnly,
    // only unread articles and those read at or after `since` (ms epoch, when the list was loaded),
    // so an article read while the list is shown keeps its row (D-13). Saved is the user's bookmark
    // collection: it lists filtered and read articles too, and ignores unreadOnly and since.
    async listVisible({
      view,
      order,
      cursor,
      limit,
      unreadOnly,
      since,
    }: {
      view: ArticleView;
      order: ReadingOrder;
      cursor: ReadingCursor | null;
      limit: number;
      unreadOnly: boolean;
      since: number;
    }): Promise<ReadingListPage> {
      const direction = order === 'newest' ? desc : asc;
      const where = listWhere(db, visible, { view, order, cursor, unreadOnly, since });
      const rows = await db
        .select({
          id: articles.id,
          title: articles.title,
          publishedAt: articles.publishedAt,
          // The feed's display name. Aliased: the SQLite plugin returns rows keyed by column name,
          // so two "title" columns would collapse into one.
          feedTitle: feedDisplayName.as('feed_title'),
          sortKey: sortKey.as('sort_key'),
          // mapWith keeps the column's boolean mode, which the alias would otherwise lose.
          isRead: sql<boolean>`${articles.isRead}`.mapWith(articles.isRead).as('is_read'),
          isStarred: sql<boolean>`${articles.isStarred}`
            .mapWith(articles.isStarred)
            .as('is_starred'),
          feedFavicon: sql<string | null>`${feeds.favicon}`.as('feed_favicon'),
          imageUrl: sql<string | null>`${articles.imageUrl}`.as('image_url'),
          categoryKey: sql<string | null>`${articleClassification.categoryKey}`.as('category_key'),
        })
        .from(articles)
        .innerJoin(feeds, eq(feeds.id, articles.feedId))
        // A primary-key lookup per row, so the list keeps its index order.
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .where(where)
        .orderBy(direction(sortKey), direction(articles.id))
        .limit(limit);
      const last = rows.at(-1);
      return {
        rows,
        next:
          rows.length === limit && last !== undefined
            ? { sortKey: last.sortKey, id: last.id }
            : null,
      };
    },

    // The id of the article next to `from` in the list the same arguments give listVisible, or null
    // at its end. Previous is the same query in the opposite order. `from` need not be in the list,
    // so an article opened directly or unsaved since still finds its neighbours.
    async neighbor({
      view,
      order,
      unreadOnly,
      since,
      from,
      direction,
    }: {
      view: ArticleView;
      order: ReadingOrder;
      unreadOnly: boolean;
      since: number;
      from: ReadingCursor;
      direction: NeighborDirection;
    }): Promise<number | null> {
      const walk: ReadingOrder =
        direction === 'next' ? order : order === 'newest' ? 'oldest' : 'newest';
      const by = walk === 'newest' ? desc : asc;
      const [row] = await db
        .select({ id: articles.id })
        .from(articles)
        .where(listWhere(db, visible, { view, order: walk, cursor: from, unreadOnly, since }))
        .orderBy(by(sortKey), by(articles.id))
        .limit(1);
      return row?.id ?? null;
    },

    // One article by id, filtered or not, or undefined when there is none.
    async getArticle(id: number): Promise<ReaderArticle | undefined> {
      const [row] = await db
        .select({
          id: articles.id,
          feedId: articles.feedId,
          title: articles.title,
          link: articles.link,
          author: articles.author,
          summary: articles.summary,
          publishedAt: articles.publishedAt,
          fetchedAt: articles.fetchedAt,
          sortKey: sortKey.as('sort_key'),
          // Aliased, as in listVisible: feeds and articles share column names.
          feedTitle: feedDisplayName.as('feed_title'),
          feedUrl: sql<string>`${feeds.url}`.as('feed_url'),
          feedFavicon: sql<string | null>`${feeds.favicon}`.as('feed_favicon'),
          contentHtml: sql<string | null>`${articleContent.html}`.as('content_html'),
          contentSource: sql<ContentSource | null>`${articleContent.source}`.as('content_source'),
          extractedAt: sql<number | null>`${articleContent.extractedAt}`.as('extracted_at'),
          isStarred: sql<boolean>`${articles.isStarred}`
            .mapWith(articles.isStarred)
            .as('is_starred'),
          categoryKey: sql<string | null>`${articleClassification.categoryKey}`.as(
            'reader_category_key',
          ),
          analysisAttempts: sql<number>`COALESCE(${analysisState.attempts}, 0)`.as(
            'analysis_attempts',
          ),
          analysisError: sql<string | null>`${analysisState.lastError}`.as('analysis_error'),
        })
        .from(articles)
        .innerJoin(feeds, eq(feeds.id, articles.feedId))
        .leftJoin(articleContent, eq(articleContent.articleId, articles.id))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
        .where(eq(articles.id, id))
        .limit(1);
      return row;
    },

    // Stores the outcome of an extraction in the article's content row, inserting one when the feed
    // carried no content. A null html keeps the html the row had, so a failure leaves the feed
    // content in place. One statement on the write queue, so it never lands inside a transaction.
    saveExtraction(articleId: number, { source, html, extractedAt }: Extraction): Promise<void> {
      return serialized(db, async () => {
        await db
          .insert(articleContent)
          .values({ articleId, source, html, extractedAt })
          .onConflictDoUpdate({
            target: articleContent.articleId,
            set: {
              source: sql`excluded.source`,
              html: sql`COALESCE(excluded.html, ${articleContent.html})`,
              extractedAt: sql`excluded.extracted_at`,
            },
          });
      });
    },

    // Marks one article read or unread. read_at is set only when it becomes read, so re-reading
    // keeps the first time; a row already in the wanted state is left alone.
    async setRead(id: number, read: boolean, now: number): Promise<void> {
      await db
        .update(articles)
        .set({ isRead: read, readAt: read ? now : null })
        .where(and(eq(articles.id, id), ne(articles.isRead, read)));
    },

    // Saves or unsaves one article. starred_at is set only when it becomes saved, so saving again
    // keeps the first time; a row already in the wanted state is left alone. Read state is untouched.
    async setStarred(id: number, starred: boolean, now: number): Promise<void> {
      await db
        .update(articles)
        .set({ isStarred: starred, starredAt: starred ? now : null })
        .where(and(eq(articles.id, id), ne(articles.isStarred, starred)));
    },

    // How many articles the view shows that are still unread.
    async countUnread(view: ArticleView): Promise<number> {
      const row = await db
        .select({ n: count() })
        .from(articles)
        .where(and(visible, viewPredicate(db, view), eq(articles.isRead, false)))
        .get();
      return row?.n ?? 0;
    },

    // How many articles each feed has that the reading list shows and that are still unread, in one
    // grouped query. A feed with none is absent from the map.
    async unreadCountsByFeed(): Promise<Map<number, number>> {
      const rows = await db
        .select({
          // Aliased, so the plugin's rows keep each column under its own name.
          feedId: sql<number>`${articles.feedId}`.as('count_feed_id'),
          unread: count().as('unread_count'),
        })
        .from(articles)
        .where(and(visible, eq(articles.isRead, false)))
        .groupBy(articles.feedId);
      return new Map(rows.map((row) => [row.feedId, row.unread]));
    },

    // How many articles each category has that the reading list shows, and how many of them are
    // unread, in one grouped query. Uncategorized articles and categories with none are absent.
    async categoryCounts(): Promise<Map<string, { total: number; unread: number }>> {
      const rows = await db
        .select({
          // Aliased, so the plugin's rows keep each column under its own name.
          categoryKey: sql<string>`${articleClassification.categoryKey}`.as('count_category_key'),
          total: count().as('category_total'),
          unread: sql<number>`SUM(CASE WHEN ${articles.isRead} = 0 THEN 1 ELSE 0 END)`
            .mapWith(Number)
            .as('category_unread'),
        })
        .from(articles)
        .innerJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .where(and(visible, isNotNull(articleClassification.categoryKey)))
        .groupBy(articleClassification.categoryKey);
      return new Map(
        rows.map((row) => [row.categoryKey, { total: row.total, unread: row.unread }]),
      );
    },

    // Marks every unread article the view shows read, in one transaction, and returns their ids so
    // exactly these can be marked unread again. The set comes from the database, not from the rows
    // a list has loaded.
    markAllRead(view: ArticleView, now: number): Promise<number[]> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const ids = (
            await tx
              .select({ id: articles.id })
              .from(articles)
              .where(and(visible, viewPredicate(db, view), eq(articles.isRead, false)))
          ).map((row) => row.id);
          for (const chunk of idChunks(ids)) {
            await tx
              .update(articles)
              .set({ isRead: true, readAt: now })
              .where(inArray(articles.id, chunk));
          }
          return ids;
        }),
      );
    },

    // Marks exactly these articles unread, in one transaction: the undo of markAllRead.
    async markUnreadMany(ids: number[]): Promise<void> {
      if (ids.length === 0) {
        return;
      }
      await serialized(db, () =>
        db.transaction(async (tx) => {
          for (const chunk of idChunks(ids)) {
            await tx
              .update(articles)
              .set({ isRead: false, readAt: null })
              .where(inArray(articles.id, chunk));
          }
        }),
      );
    },
  };
}

export type ArticleRepo = ReturnType<typeof createArticleRepo>;
