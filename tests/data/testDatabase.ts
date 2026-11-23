import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { AppDatabase } from '../../src/data/database';
import { migrate } from '../../src/data/migrate';

export type LoggedQuery = { query: string; params: unknown[] };

// An in-memory better-sqlite3 database behind the same sqlite-proxy driver the app uses.
// Every statement Drizzle sends is recorded in `queries`.
export function createTestDatabase(): {
  db: AppDatabase;
  sqlite: Database.Database;
  queries: LoggedQuery[];
} {
  const sqlite = new Database(':memory:');
  const queries: LoggedQuery[] = [];
  const db = drizzle(async (query, params, method) => {
    queries.push({ query, params });
    const statement = sqlite.prepare(query);
    if (method === 'run') {
      statement.run(...params);
      return { rows: [] };
    }
    statement.raw(true);
    // A missing row stays undefined, which Drizzle reads as "no row".
    const rows = method === 'get' ? statement.get(...params) : statement.all(...params);
    return { rows: rows as unknown[] };
  });
  return { db, sqlite, queries };
}

// A migrated test database.
export async function createMigratedDatabase() {
  const test = createTestDatabase();
  await migrate(test.db);
  return test;
}

export function count(sqlite: Database.Database, table: string): number {
  return (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
}
