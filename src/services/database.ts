// The app database for every service: opened and migrated once, before the first query.
import type { AppDatabase } from '../data/database';
import { migrate } from '../data/migrate';
import { openDatabase } from '../platform/db';

let database: Promise<AppDatabase> | null = null;

export function appDatabase(): Promise<AppDatabase> {
  database ??= openDatabase().then(async (db) => {
    await migrate(db);
    return db;
  });
  return database;
}
