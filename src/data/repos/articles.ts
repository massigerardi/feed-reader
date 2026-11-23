// Article queries for the lists. Pages are keyset-paged through idx_articles_sort_key, never
// loaded whole.
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { AppDatabase } from '../database';
import { articleOverride, articles, criteria, criterionMatches, feeds } from '../schema';

export type ReadingOrder = 'newest' | 'oldest';

// The last row of a page; the next page starts after it.
export type ReadingCursor = { sortKey: number; id: number };

export type ReadingListRow = {
  id: number;
  title: string;
  publishedAt: number | null;
  feedTitle: string;
  // COALESCE(published_at, fetched_at): undated articles sort by when they were fetched.
  sortKey: number;
};

export type ReadingListPage = {
  rows: ReadingListRow[];
  // Null when this page is the last one.
  next: ReadingCursor | null;
};

// Must match the idx_articles_sort_key expression, so SQLite reads the order from the index.
const sortKey = sql<number>`COALESCE(${articles.publishedAt}, ${articles.fetchedAt})`;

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

export function createArticleRepo(db: AppDatabase) {
  const visible = notFiltered(db);
  return {
    // One page of non-filtered articles, starting after the cursor.
    async listVisible({
      order,
      cursor,
      limit,
    }: {
      order: ReadingOrder;
      cursor: ReadingCursor | null;
      limit: number;
    }): Promise<ReadingListPage> {
      const direction = order === 'newest' ? desc : asc;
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
      const rows = await db
        .select({
          id: articles.id,
          title: articles.title,
          publishedAt: articles.publishedAt,
          // Aliased: the SQLite plugin returns rows keyed by column name, so two "title"
          // columns would collapse into one.
          feedTitle: sql<string>`${feeds.title}`.as('feed_title'),
          sortKey: sortKey.as('sort_key'),
        })
        .from(articles)
        .innerJoin(feeds, eq(feeds.id, articles.feedId))
        .where(and(visible, after))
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
  };
}

export type ArticleRepo = ReturnType<typeof createArticleRepo>;
