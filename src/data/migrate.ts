/// <reference types="vite/client" />
// Applies the drizzle-kit migrations in journal order, each once, and records them in
// schema_migrations. The app runs it before its first query; tests run it on better-sqlite3.
import { sql } from 'drizzle-orm';
import type { AppDatabase } from './database';
import journalJson from './migrations/meta/_journal.json?raw';

type Journal = { entries: { idx: number; tag: string }[] };

export type Migration = { version: number; tag: string; statements: string[] };

const files = import.meta.glob<string>('./migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const migrations: Migration[] = (JSON.parse(journalJson) as Journal).entries
  .toSorted((a, b) => a.idx - b.idx)
  .map(({ idx, tag }) => {
    const file = files[`./migrations/${tag}.sql`];
    if (file === undefined) {
      throw new Error(`Missing migration file ${tag}.sql`);
    }
    const statements = file
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter((statement) => statement !== '');
    return { version: idx, tag, statements };
  });

export async function migrate(db: AppDatabase): Promise<void> {
  await db.run(
    sql`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, tag TEXT NOT NULL, applied_at INTEGER NOT NULL)`,
  );
  const applied = new Set(
    (await db.values<[number]>(sql`SELECT version FROM schema_migrations`)).map(([v]) => v),
  );
  for (const migration of migrations) {
    if (applied.has(migration.version)) {
      continue;
    }
    await db.transaction(async (tx) => {
      for (const statement of migration.statements) {
        await tx.run(sql.raw(statement));
      }
      await tx.run(
        sql`INSERT INTO schema_migrations (version, tag, applied_at) VALUES (${migration.version}, ${migration.tag}, ${Date.now()})`,
      );
    });
  }
}
