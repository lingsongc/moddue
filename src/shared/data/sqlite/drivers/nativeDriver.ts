// SQLite driver for Android, through the Capacitor SQLite plugin.
import { BEGIN_TRANSACTION, COMMIT_TRANSACTION, ROLLBACK_TRANSACTION } from '../database';
import { normalizeRow } from './normalizeRow';
import type { SqlDriver, SqlRow, SqlValue } from '../sqlTypes';

// Schema and PRAGMA statements use the plugin's execute(); data changes use run(), which binds parameters.
const ddlOrPragma = /^\s*(?:--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(?:CREATE|ALTER|DROP|PRAGMA|VACUUM|REINDEX|ANALYZE)\b/i;

type ConnectionManager = import('@capacitor-community/sqlite').SQLiteConnection;

// One connection manager per page, so its JS connection registry persists between driver opens.
let connectionManager: Promise<ConnectionManager> | undefined;

function getConnectionManager(): Promise<ConnectionManager> {
  connectionManager ??= import('@capacitor-community/sqlite').then(
    ({ CapacitorSQLite, SQLiteConnection }) => new SQLiteConnection(CapacitorSQLite),
    (error: unknown) => {
      // Let a later open retry a failed module load.
      connectionManager = undefined;
      throw error;
    },
  );
  return connectionManager;
}

export async function openNativeDriver(name: string): Promise<SqlDriver> {
  const manager = await getConnectionManager();
  // After a WebView reload the native registry can still hold this name while the JS registry is empty.
  // Reconciling closes such native leftovers (result: false is expected then), so createConnection cannot collide.
  await manager.checkConnectionsConsistency();
  const exists = (await manager.isConnection(name, false)).result === true;
  const connection = exists
    ? await manager.retrieveConnection(name, false)
    : await manager.createConnection(name, false, 'no-encryption', 1, false);
  try {
    if ((await connection.isDBOpen()).result !== true) await connection.open();
    // Clear any transaction a previous page left open before migrations run.
    // The plugin treats this as a no-op without an active transaction, but it needs an open database.
    await connection.rollbackTransaction();
  } catch (error) {
    try {
      await manager.closeConnection(name, false);
    } catch (closeError) {
      throw new AggregateError([error, closeError], 'Native SQLite failed to open and close its connection');
    }
    throw error;
  }

  // createDatabase blocks SQL once close starts, merges overlapping closes and retries a failed close.
  return {
    async execute(sql: string, params: readonly SqlValue[] = []): Promise<void> {
      if (sql === BEGIN_TRANSACTION) {
        await connection.beginTransaction();
      } else if (sql === COMMIT_TRANSACTION) {
        await connection.commitTransaction();
      } else if (sql === ROLLBACK_TRANSACTION) {
        await connection.rollbackTransaction();
      } else if (params.length > 0 || !ddlOrPragma.test(sql)) {
        await connection.run(sql, [...params], false);
      } else {
        await connection.execute(sql, false);
      }
    },
    async query(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
      const result = await connection.query(sql, [...params]);
      if (!Array.isArray(result.values)) throw new Error('Native SQLite returned an invalid query result');
      return result.values.map(normalizeRow);
    },
    close: () => manager.closeConnection(name, false),
  };
}
