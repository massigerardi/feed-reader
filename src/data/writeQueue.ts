// One write queue per database. The database is one connection, and Drizzle runs a transaction as
// plain begin/commit statements on it, so overlapping transactions would fail. Every repository
// runs its transactions through serialized(), one after another, whichever repository started them.
import type { AppDatabase } from './database';

const lastWrites = new WeakMap<AppDatabase, Promise<unknown>>();

// Runs the write after every earlier one on this database has settled. A failed write does not
// stop the next.
export function serialized<T>(db: AppDatabase, write: () => Promise<T>): Promise<T> {
  const lastWrite = lastWrites.get(db) ?? Promise.resolve();
  const result = lastWrite.then(write, write);
  const settled = result.catch(() => {});
  lastWrites.set(db, settled);
  return result;
}
