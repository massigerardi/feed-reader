// The app database: the SQLite plugin behind drizzle-orm/sqlite-proxy. Unencrypted.
// In the browser dev mode the plugin runs on jeep-sqlite and persists to IndexedDB.
import { Capacitor } from '@capacitor/core';
import {
  CapacitorSQLite,
  SQLiteConnection,
  type SQLiteDBConnection,
} from '@capacitor-community/sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { AppDatabase } from '../data/database';

const DB_NAME = 'feedreader';

async function startWebStore(sqlite: SQLiteConnection): Promise<void> {
  if (!import.meta.env.DEV) {
    throw new Error('The browser database runs only in the Vite dev server');
  }
  const { defineJeepSqlite } = await import('./dbWeb');
  await defineJeepSqlite();
  await sqlite.initWebStore();
}

// A WebView reload keeps the native connection, so reuse it when it exists.
async function connect(sqlite: SQLiteConnection): Promise<SQLiteDBConnection> {
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  const connection =
    consistent && exists
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  if (!(await connection.isDBOpen()).result) {
    await connection.open();
  }
  return connection;
}

export async function openDatabase(): Promise<AppDatabase> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const isWeb = !Capacitor.isNativePlatform();
  if (isWeb) {
    await startWebStore(sqlite);
  }
  const connection = await connect(sqlite);
  const persist = isWeb ? () => sqlite.saveToStore(DB_NAME) : async () => {};
  let inTransaction = false;

  return drizzle(async (query, params, method) => {
    // Drizzle runs transactions as plain begin/commit/rollback statements. The plugin wraps
    // statements in its own transactions unless told not to, so map these to its API.
    switch (query.trim().toLowerCase()) {
      case 'begin':
        await connection.beginTransaction();
        inTransaction = true;
        return { rows: [] };
      case 'commit':
        try {
          await connection.commitTransaction();
        } finally {
          inTransaction = false;
        }
        await persist();
        return { rows: [] };
      case 'rollback':
        inTransaction = false;
        await connection.rollbackTransaction();
        return { rows: [] };
    }
    if (method === 'run') {
      await connection.run(query, params, false);
      if (!inTransaction) {
        await persist();
      }
      return { rows: [] };
    }
    // The plugin returns rows as objects in column order; Drizzle reads them as arrays.
    const rows = ((await connection.query(query, params)).values ?? []).map((row) =>
      Object.values(row),
    );
    return { rows: method === 'get' ? rows[0] : rows };
  });
}
