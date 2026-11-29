// The usage ledger (SET-05): what analysis spent, per device-local day and provider. Every request
// reserves its estimate before it is sent, within the daily cap (SET-06), and settles it afterwards on
// the booking's own day, so a request that never comes back stays counted as an estimate. The
// figures never leave the device.
import { eq, type SQL, sql } from 'drizzle-orm';
import type { AppDatabase } from '../database';
import { usageLedger } from '../schema';
import { serialized } from '../writeQueue';

// How a booked request ended (AI-SPEC): actual replaces the estimate with the reported counts,
// release removes it for a request certainly not billed, keep leaves it counted when the request may
// have been billed but no count arrived.
export type Settlement =
  | { kind: 'actual'; input: number; output: number }
  | { kind: 'release' }
  | { kind: 'keep' };

// A booking and the daily cap it must fit under, over every provider of its day.
export type Reservation = { day: string; providerId: string; tokens: number; dailyCap: number };

// The figures of a day or month, summed over every provider. tokens includes the estimates, which
// estimated gives on their own.
export type UsageFigures = {
  articles: number;
  tokens: number;
  estimated: number;
  requests: number;
};

const pad = (value: number) => String(value).padStart(2, '0');

// The device-local date of `now`, YYYY-MM-DD.
export function localDay(now: number): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The sums, aliased (the SQLite plugin returns rows keyed by column name), 0 with no rows.
const figureColumns = {
  articles: sql<number>`COALESCE(SUM(${usageLedger.articles}), 0)`.as('usage_articles'),
  tokens:
    sql<number>`COALESCE(SUM(${usageLedger.inputTokens} + ${usageLedger.outputTokens} + ${usageLedger.reservedTokens}), 0)`.as(
      'usage_tokens',
    ),
  estimated: sql<number>`COALESCE(SUM(${usageLedger.reservedTokens}), 0)`.as('usage_estimated'),
  requests: sql<number>`COALESCE(SUM(${usageLedger.requests}), 0)`.as('usage_requests'),
};

const NO_FIGURES: UsageFigures = { articles: 0, tokens: 0, estimated: 0, requests: 0 };

export function createUsageRepo(db: AppDatabase) {
  // Adds to the day's row of the provider, creating it.
  const insertOrAdd = (
    target: Pick<AppDatabase, 'insert'>,
    day: string,
    providerId: string,
    values: { reservedTokens?: number; requests?: number; articles?: number },
  ) =>
    target
      .insert(usageLedger)
      .values({ day, providerId, ...values })
      .onConflictDoUpdate({
        target: [usageLedger.day, usageLedger.providerId],
        set: {
          reservedTokens: sql`${usageLedger.reservedTokens} + ${values.reservedTokens ?? 0}`,
          requests: sql`${usageLedger.requests} + ${values.requests ?? 0}`,
          articles: sql`${usageLedger.articles} + ${values.articles ?? 0}`,
        },
      });

  const figures = async (where: SQL): Promise<UsageFigures> => {
    const [row] = await db.select(figureColumns).from(usageLedger).where(where);
    return row ?? NO_FIGURES;
  };

  return {
    // Books one request's estimate before it is sent, unless the day's tokens (input, output and
    // estimates, over every provider) plus this booking would go above the cap: then it writes
    // nothing and gives false. Reaching the cap exactly is allowed. One transaction on the write
    // queue, so two reservations never both take the last room.
    reserve({ day, providerId, tokens, dailyCap }: Reservation): Promise<boolean> {
      return serialized(db, () =>
        db.transaction(async (tx) => {
          const [row] = await tx
            .select({ tokens: figureColumns.tokens })
            .from(usageLedger)
            .where(eq(usageLedger.day, day));
          if ((row?.tokens ?? 0) + tokens > dailyCap) {
            return false;
          }
          await insertOrAdd(tx, day, providerId, { reservedTokens: tokens, requests: 1 });
          return true;
        }),
      );
    },

    // Settles a booking on its own day, and counts the article results stored from its reply.
    settle(
      entry: { day: string; providerId: string; reserved: number; articles: number },
      settlement: Settlement,
    ): Promise<void> {
      const actual = settlement.kind === 'actual' ? settlement : { input: 0, output: 0 };
      const freed = settlement.kind === 'keep' ? 0 : entry.reserved;
      return serialized(db, async () => {
        await db
          .update(usageLedger)
          .set({
            inputTokens: sql`${usageLedger.inputTokens} + ${actual.input}`,
            outputTokens: sql`${usageLedger.outputTokens} + ${actual.output}`,
            reservedTokens: sql`${usageLedger.reservedTokens} - ${freed}`,
            articles: sql`${usageLedger.articles} + ${entry.articles}`,
          })
          .where(
            sql`${usageLedger.day} = ${entry.day} AND ${usageLedger.providerId} = ${entry.providerId}`,
          );
      });
    },

    // Counts results copied by link, which made no request.
    addArticles({
      day,
      providerId,
      articles,
    }: {
      day: string;
      providerId: string;
      articles: number;
    }): Promise<void> {
      return serialized(db, async () => {
        await insertOrAdd(db, day, providerId, { articles });
      });
    },

    // One day's figures, YYYY-MM-DD.
    dayUsage(day: string): Promise<UsageFigures> {
      return figures(eq(usageLedger.day, day));
    },

    // One month's figures, YYYY-MM: every day of it.
    monthUsage(month: string): Promise<UsageFigures> {
      return figures(sql`substr(${usageLedger.day}, 1, 7) = ${month}`);
    },

    // Whether anything was ever booked or counted.
    async hasRows(): Promise<boolean> {
      const rows = await db
        .select({ one: sql<number>`1`.as('usage_any') })
        .from(usageLedger)
        .limit(1);
      return rows.length > 0;
    },
  };
}

export type UsageRepo = ReturnType<typeof createUsageRepo>;
