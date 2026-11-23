// The app's Drizzle database. src/platform/db.ts backs it with the SQLite plugin, tests with
// better-sqlite3; both go through drizzle-orm/sqlite-proxy, so repositories run the same code.
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';

export type AppDatabase = SqliteRemoteDatabase;
