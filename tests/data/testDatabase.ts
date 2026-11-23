import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { AppDatabase } from '../../src/data/database';
import { migrate } from '../../src/data/migrate';

// An in-memory better-sqlite3 database behind the same sqlite-proxy driver the app uses.
export function createTestDatabase(): { db: AppDatabase; sqlite: Database.Database } {
  const sqlite = new Database(':memory:');
  const db = drizzle(async (query, params, method) => {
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
  return { db, sqlite };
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
