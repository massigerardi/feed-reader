// Analysis work and results. Pending work is derived from stored state, never queued: an article of a
// followed feed with no classification, fewer than MAX_ATTEMPTS attempts and no wait still running.
// Results are written only by saveResults; attempts are counted by markStarted and given back only
// by refund; failures are recorded by fail and sweepStuck.
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import type { SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '../database';
import { analysisState, articleClassification, articles, feeds } from '../schema';
import { serialized } from '../writeQueue';

// After this many attempts without a result, an article is shown as it is, uncategorized (D-16).
export const MAX_ATTEMPTS = 3;

export type PendingArticle = {
  id: number;
  attempts: number;
  title: string;
  link: string | null;
  // The feed's source country, sent with the article, or null for none.
  country: string | null;
  lastError: string | null;
};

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

// Ids per statement, so the bound parameters stay under SQLite's historical limit of 999.
const IDS_PER_STATEMENT = 500;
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
    // followed feeds (D-28). No prompt or taxonomy version condition: a stored result is final (D-23).
    pending(limit: number, now: number): Promise<PendingArticle[]> {
      return db
        .select({
          // Aliased: the SQLite plugin returns rows keyed by column name.
          id: sql<number>`${articles.id}`.as('pending_id'),
          attempts: attemptsSoFar.as('pending_attempts'),
          title: sql<string>`${articles.title}`.as('pending_title'),
          link: sql<string | null>`${articles.link}`.as('pending_link'),
          country: sql<string | null>`${feeds.sourceCountry}`.as('pending_country'),
          lastError: sql<string | null>`${analysisState.lastError}`.as('pending_last_error'),
        })
        .from(articles)
        .innerJoin(feeds, and(eq(feeds.id, articles.feedId), isNull(feeds.removedAt)))
        .leftJoin(articleClassification, eq(articleClassification.articleId, articles.id))
        .leftJoin(analysisState, eq(analysisState.articleId, articles.id))
        .where(
          and(
            isNull(articleClassification.articleId),
            lt(attemptsSoFar, MAX_ATTEMPTS),
            or(isNull(analysisState.nextAttemptAt), lte(analysisState.nextAttemptAt, now)),
          ),
        )
        .orderBy(desc(sortKey), desc(articles.id))
        .limit(limit);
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
          ),
        );
      return row?.n ?? 0;
    },

    // The earliest time after `now` at which a waiting article becomes pending, or null for none.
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
