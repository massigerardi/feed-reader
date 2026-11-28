// Analysis work and results. Pending work is derived from stored state, never queued: an article of a
// followed feed with no classification, fewer than MAX_ATTEMPTS attempts, no wait still running and
// not older than MAX_ANALYSIS_AGE_MS.
// Results are written by saveResults (a provider's reply) and copied from a stored result with the
// same link and country by reuseByLink (no request); attempts are counted by markStarted and given
// back only by refund; failures are recorded by fail and sweepStuck.
import {
  type AnyColumn,
  and,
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
  sql,
} from 'drizzle-orm';
import { alias, type SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '../database';
import { analysisState, articleClassification, articles, feeds } from '../schema';
import { serialized } from '../writeQueue';

// After this many attempts without a result, an article is shown as it is, uncategorized (D-16).
export const MAX_ATTEMPTS = 3;

// An article whose COALESCE(published_at, fetched_at) is further than this before now is never sent:
// it is not pending, though it can still get a result copied by link. Exactly this old is still sent,
// and so is a future date.
export const MAX_ANALYSIS_AGE_MS = 72 * 60 * 60 * 1000;

export type PendingArticle = {
  id: number;
  attempts: number;
  title: string;
  link: string | null;
  // The feed's source country, sent with the article, or null for none.
  country: string | null;
  lastError: string | null;
  // COALESCE(published_at, fetched_at), the queue order with the id.
  sortKey: number;
  // Another article of the same feed has the same link, so the link does not identify this one.
  linkSharedInFeed: boolean;
};

// The link and country a group of pending articles shares (pendingTwins).
export type LinkKey = { link: string; country: string | null };

// One result copied by reuseByLink.
export type CopiedResult = { id: number; categoryKey: string };

// How one attempt ended for one article: the error to record and when it may be sent again.
export type AttemptOutcome = { id: number; error: string; nextAt: number | null };

// The error of an attempt that was counted but never settled (D-16 after a killed app).
export const INTERRUPTED = 'interrupted';
// The error of an article the provider rejected when sent alone. It is remembered through every
// later attempt and failure, so that article never counts toward a pause again (D-31).
export const REJECTED = 'rejected';

// One result to store: the category key, the language the model saw and the country that was sent.
export type AnalysisResultRow = {
  id: number;
  categoryKey: string;
  detectedLang: string | null;
  sourceCountry: string | null;
};

// What made the results, stamped on each one.
export type AnalysisStamp = {
  providerId: string;
  modelId: string;
  promptVersion: number;
  taxonomyVersion: number;
  analyzedAt: number;
};

// Must match the idx_articles_sort_key expression, so SQLite reads the order from the index.
const sortKey = sql<number>`COALESCE(${articles.publishedAt}, ${articles.fetchedAt})`;

const attemptsSoFar = sql<number>`COALESCE(${analysisState.attempts}, 0)`;

// Not too old to be sent at `now`, on the sort key, so idx_articles_sort_key still serves the order.
const recentEnough = (now: number) => gte(sortKey, now - MAX_ANALYSIS_AGE_MS);

// Another article of the same feed with the same link, looked up through idx_articles_link.
function linkTwinInFeed(
  db: AppDatabase,
  article: { id: AnyColumn; feedId: AnyColumn; link: AnyColumn },
  name: string,
) {
  const other = alias(articles, name);
  return db
    .select({ one: sql`1` })
    .from(other)
    .where(
      and(eq(other.link, article.link), eq(other.feedId, article.feedId), ne(other.id, article.id)),
    );
}

// The columns of a PendingArticle. Aliased: the SQLite plugin returns rows keyed by column name.
function pendingColumns(db: AppDatabase) {
  return {
    id: sql<number>`${articles.id}`.as('pending_id'),
    attempts: attemptsSoFar.as('pending_attempts'),
    title: sql<string>`${articles.title}`.as('pending_title'),
    link: sql<string | null>`${articles.link}`.as('pending_link'),
    country: sql<string | null>`${feeds.sourceCountry}`.as('pending_country'),
    lastError: sql<string | null>`${analysisState.lastError}`.as('pending_last_error'),
    sortKey: sortKey.as('pending_sort_key'),
    linkSharedInFeed: sql<boolean>`${exists(linkTwinInFeed(db, articles, 'pending_twin'))}`
      .mapWith((value) => Number(value) === 1)
      .as('pending_link_shared'),
  };
}

const linkKey = (link: string, country: string | null) => JSON.stringify([link, country]);

// Ids per statement, so the bound parameters stay under SQLite's historical limit of 999.
const IDS_PER_STATEMENT = 500;
// The most results one reuseByLink call copies; a call that copies this many may leave more.
export const REUSE_LIMIT = IDS_PER_STATEMENT;
// Rows per INSERT: a classification row binds ten parameters.
const ROWS_PER_INSERT = 50;

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

// Updates the attempt rows of these articles in one transaction, one statement per distinct error
// and time.
function writeState(
  db: AppDatabase,
  outcomes: AttemptOutcome[],
  set: (outcome: AttemptOutcome) => SQLiteUpdateSetSource<typeof analysisState>,
): Promise<void> {
  if (outcomes.length === 0) {
    return Promise.resolve();
  }
  const groups = new Map<string, { outcome: AttemptOutcome; ids: number[] }>();
  for (const outcome of outcomes) {
    const key = JSON.stringify([outcome.error, outcome.nextAt]);
    const group = groups.get(key) ?? { outcome, ids: [] };
    group.ids.push(outcome.id);
    groups.set(key, group);
  }
  return serialized(db, () =>
    db.transaction(async (tx) => {
      for (const { outcome, ids } of groups.values()) {
        for (const chunk of chunks(ids, IDS_PER_STATEMENT)) {
          await tx
            .update(analysisState)
            .set(set(outcome))
            .where(inArray(analysisState.articleId, chunk));
        }
      }
    }),
  );
}

export function createAnalysisRepo(db: AppDatabase) {
  return {
    // Up to `limit` pending articles, newest first (D-13), ties by id descending. Only articles of
    // followed feeds (D-28) not older than MAX_ANALYSIS_AGE_MS. No prompt or taxonomy version
    // condition: a stored result is final (D-23).
    pending(limit: number, now: number): Promise<PendingArticle[]> {
      return db
        .select(pendingColumns(db))
        .from(articles)
        .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
        .where(
          and(
            isNull(articleClassification.articleId),
            lt(attemptsSoFar, MAX_ATTEMPTS),
            or(isNull(analysisState.nextAttemptAt), lte(analysisState.nextAttemptAt, now)),
            recentEnough(now),
          ),
        )
        .orderBy(desc(sortKey), desc(articles.id))
        .limit(limit);
    },

    // Every unclassified article of a followed feed with attempts left, not older than
    // MAX_ANALYSIS_AGE_MS at `now`, that has one of these links and countries, whatever its due time
    // or place in the queue, and whose link occurs once in its feed. Looked up through
    // idx_articles_link.
    async pendingTwins(items: LinkKey[], now: number): Promise<PendingArticle[]> {
      const wanted = new Set(items.map(({ link, country }) => linkKey(link, country)));
      const links = [...new Set(items.map(({ link }) => link))];
      const twins: PendingArticle[] = [];
      for (const chunk of chunks(links, IDS_PER_STATEMENT)) {
        const rows = await db
          .select(pendingColumns(db))
          .from(articles)
          .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
          .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
          .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
          .where(
            and(
              inArray(articles.link, chunk),
              isNull(articleClassification.articleId),
              lt(attemptsSoFar, MAX_ATTEMPTS),
              recentEnough(now),
              notExists(linkTwinInFeed(db, articles, 'pending_twin')),
            ),
          );
        twins.push(
          ...rows.filter((row) => row.link !== null && wanted.has(linkKey(row.link, row.country))),
        );
      }
      return twins;
    },

    // Copies a stored result to unclassified articles of followed feeds with attempts left that have
    // the same non-null link and country (null matches null), from a donor stamped with these
    // versions, when the link occurs once in each feed involved. One transaction, at most
    // REUSE_LIMIT articles per call; each copy clears the article's attempt state. Returns the
    // copied rows.
    reuseByLink({
      promptVersion,
      taxonomyVersion,
    }: {
      promptVersion: number;
      taxonomyVersion: number;
    }): Promise<CopiedResult[]> {
      const donor = alias(articles, 'donor');
      const donorResult = alias(articleClassification, 'donor_result');
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const matches = await tx
            .select({
              id: sql<number>`${articles.id}`.as('reuse_id'),
              donorId: sql<number>`MIN(${donor.id})`.as('reuse_donor_id'),
            })
            .from(articles)
            .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
            .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
            .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
            .innerJoin(donor, and(eq(donor.link, articles.link), ne(donor.id, articles.id)))
            .innerJoin(
              donorResult,
              and(
                eq(donorResult.articleId, donor.id),
                eq(donorResult.promptVersion, promptVersion),
                eq(donorResult.taxonomyVersion, taxonomyVersion),
                sql`${donorResult.sourceCountry} IS ${feeds.sourceCountry}`,
              ),
            )
            .where(
              and(
                isNotNull(articles.link),
                isNull(articleClassification.articleId),
                lt(attemptsSoFar, MAX_ATTEMPTS),
                notExists(linkTwinInFeed(db, articles, 'recipient_twin')),
                notExists(linkTwinInFeed(db, donor, 'donor_twin')),
              ),
            )
            .groupBy(articles.id)
            .limit(REUSE_LIMIT);
          if (matches.length === 0) {
            return [];
          }
          const donors = new Map(
            (
              await tx
                .select()
                .from(articleClassification)
                .where(
                  inArray(
                    articleClassification.articleId,
                    matches.map((match) => match.donorId),
                  ),
                )
            ).map((row) => [row.articleId, row]),
          );
          const copies = matches.flatMap(({ id, donorId }) => {
            const result = donors.get(donorId);
            return result === undefined ? [] : [{ ...result, articleId: id }];
          });
          for (const part of chunks(copies, ROWS_PER_INSERT)) {
            await tx.insert(articleClassification).values(part);
          }
          const ids = copies.map((copy) => copy.articleId);
          if (ids.length > 0) {
            await tx.delete(analysisState).where(inArray(analysisState.articleId, ids));
          }
          return copies.map((copy) => ({
            id: copy.articleId,
            categoryKey: copy.categoryKey as string,
          }));
        }),
      );
    },

    // Counts one more attempt for each article, committed before its request is sent, so a request
    // that never comes back still counts. It clears the last error, except the REJECTED mark, which
    // is kept. An article deleted meanwhile is skipped.
    markStarted(ids: number[]): Promise<void> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          for (const chunk of chunks(ids, IDS_PER_STATEMENT)) {
            const existing = await tx
              .select({ id: articles.id })
              .from(articles)
              .where(inArray(articles.id, chunk));
            for (const rows of chunks(existing, ROWS_PER_INSERT)) {
              await tx
                .insert(analysisState)
                .values(rows.map(({ id }) => ({ articleId: id, attempts: 1, lastError: null })))
                .onConflictDoUpdate({
                  target: analysisState.articleId,
                  set: {
                    attempts: sql`${analysisState.attempts} + 1`,
                    lastError: sql`CASE WHEN ${analysisState.lastError} = ${REJECTED} THEN ${REJECTED} END`,
                  },
                });
            }
          }
        }),
      );
    },

    // Records a failed attempt: the attempt markStarted counted stands (it was billed, or it is an
    // article rejected alone, D-27, D-31), with the error and when the article may be sent again.
    fail(outcomes: AttemptOutcome[]): Promise<void> {
      return writeState(db, outcomes, ({ error, nextAt }) => ({
        lastError: error,
        nextAttemptAt: nextAt,
      }));
    },

    // Gives back the attempt markStarted counted, for a request that was certainly not billed
    // (D-27), never below zero, with the error and when the article may be sent again.
    refund(outcomes: AttemptOutcome[]): Promise<void> {
      return writeState(db, outcomes, ({ error, nextAt }) => ({
        attempts: sql`MAX(0, ${analysisState.attempts} - 1)`,
        lastError: error,
        nextAttemptAt: nextAt,
      }));
    },

    // An article whose last attempt was counted but never settled (the app was killed during its
    // request) has no error recorded. At MAX_ATTEMPTS it can never be sent again, so it is marked
    // failed here. Returns the ids it marked.
    sweepStuck(): Promise<number[]> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const stuck = (
            await tx
              .select({ id: analysisState.articleId })
              .from(analysisState)
              .leftJoin(
                articleClassification,
                eq(articleClassification.articleId, analysisState.articleId),
              )
              .where(
                and(
                  isNull(articleClassification.articleId),
                  gte(analysisState.attempts, MAX_ATTEMPTS),
                  isNull(analysisState.lastError),
                ),
              )
          ).map(({ id }) => id);
          for (const chunk of chunks(stuck, IDS_PER_STATEMENT)) {
            await tx
              .update(analysisState)
              .set({ lastError: INTERRUPTED })
              .where(inArray(analysisState.articleId, chunk));
          }
          return stuck;
        }),
      );
    },

    // Articles of followed feeds shown as they are after MAX_ATTEMPTS failed attempts (D-16).
    async countFailed(): Promise<number> {
      const [row] = await db
        .select({ n: count().as('failed_count') })
        .from(analysisState)
        .innerJoin(articles, eq(articles.id, analysisState.articleId))
        .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .where(
          and(
            isNull(articleClassification.articleId),
            gte(analysisState.attempts, MAX_ATTEMPTS),
            isNotNull(analysisState.lastError),
          ),
        );
      return row?.n ?? 0;
    },

    // How many articles pending(…, now) would give with no limit.
    async countPending(now: number): Promise<number> {
      const [row] = await db
        .select({ n: count().as('pending_count') })
        .from(articles)
        .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
        .where(
          and(
            isNull(articleClassification.articleId),
            lt(attemptsSoFar, MAX_ATTEMPTS),
            or(isNull(analysisState.nextAttemptAt), lte(analysisState.nextAttemptAt, now)),
            recentEnough(now),
          ),
        );
      return row?.n ?? 0;
    },

    // The earliest time after `now` at which a waiting article becomes pending, or null for none. An
    // article already too old at `now` arms nothing.
    async nextDueAt(now: number): Promise<number | null> {
      const [row] = await db
        .select({ due: sql<number | null>`MIN(${analysisState.nextAttemptAt})`.as('next_due_at') })
        .from(analysisState)
        .innerJoin(articles, eq(articles.id, analysisState.articleId))
        .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .where(
          and(
            isNull(articleClassification.articleId),
            lt(analysisState.attempts, MAX_ATTEMPTS),
            gt(analysisState.nextAttemptAt, now),
            recentEnough(now),
          ),
        );
      return row?.due ?? null;
    },

    // Ends every article's wait, keeping its attempts (D-30).
    clearWaits(): Promise<void> {
      return serialized(db, async () => {
        await db
          .update(analysisState)
          .set({ nextAttemptAt: null })
          .where(isNotNull(analysisState.nextAttemptAt));
      });
    },

    // Stores the results of the articles that still exist, stamped, and clears their attempt state, in
    // one transaction. Returns the ids it saved.
    saveResults(rows: AnalysisResultRow[], stamp: AnalysisStamp): Promise<number[]> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const saved: number[] = [];
          for (const chunk of chunks(rows, IDS_PER_STATEMENT)) {
            const ids = chunk.map((row) => row.id);
            const existing = new Set(
              (
                await tx.select({ id: articles.id }).from(articles).where(inArray(articles.id, ids))
              ).map((row) => row.id),
            );
            const kept = chunk.filter((row) => existing.has(row.id));
            for (const part of chunks(kept, ROWS_PER_INSERT)) {
              await tx
                .insert(articleClassification)
                .values(
                  part.map((row) => ({
                    articleId: row.id,
                    categoryKey: row.categoryKey,
                    confidence: null,
                    detectedLang: row.detectedLang,
                    sourceCountry: row.sourceCountry,
                    ...stamp,
                  })),
                )
                .onConflictDoUpdate({
                  target: articleClassification.articleId,
                  set: {
                    categoryKey: sql`excluded.category_key`,
                    confidence: null,
                    detectedLang: sql`excluded.detected_lang`,
                    sourceCountry: sql`excluded.source_country`,
                    providerId: sql`excluded.provider_id`,
                    modelId: sql`excluded.model_id`,
                    promptVersion: sql`excluded.prompt_version`,
                    taxonomyVersion: sql`excluded.taxonomy_version`,
                    analyzedAt: sql`excluded.analyzed_at`,
                  },
                });
            }
            const keptIds = kept.map((row) => row.id);
            if (keptIds.length > 0) {
              await tx.delete(analysisState).where(inArray(analysisState.articleId, keptIds));
            }
            saved.push(...keptIds);
          }
          return saved;
        }),
      );
    },
  };
}

export type AnalysisRepo = ReturnType<typeof createAnalysisRepo>;
