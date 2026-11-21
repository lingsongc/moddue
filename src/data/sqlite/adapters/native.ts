import type { SqlDriver, SqlRow, SqlValue } from '../types';

const namePattern = /^[A-Za-z0-9._-]+$/;
const transactionCommands = {
  begin: /^\s*BEGIN\s+IMMEDIATE\s*;?\s*$/i,
  commit: /^\s*COMMIT\s*;?\s*$/i,
  rollback: /^\s*ROLLBACK\s*;?\s*$/i,
};
const ddlOrPragma = /^\s*(?:--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(?:CREATE|ALTER|DROP|PRAGMA|VACUUM|REINDEX|ANALYZE)\b/i;

type SQLiteConnectionInstance = import('@capacitor-community/sqlite').SQLiteConnection;

// One plugin wrapper per page, so its JS connection registry persists between driver opens.
let sharedConnection: Promise<SQLiteConnectionInstance> | undefined;

function getSharedConnection(): Promise<SQLiteConnectionInstance> {
  sharedConnection ??= import('@capacitor-community/sqlite').then(
    ({ CapacitorSQLite, SQLiteConnection }) => new SQLiteConnection(CapacitorSQLite),
    (error: unknown) => {
      // Let a later open retry a failed module load.
      sharedConnection = undefined;
      throw error;
    },
  );
  return sharedConnection;
}

export async function openNativeDriver(name: string): Promise<SqlDriver> {
  if (!namePattern.test(name)) throw new Error('Invalid SQLite database name');

  const sqlite = await getSharedConnection();
  // After a WebView reload the native registry can still hold this name while the JS registry is empty.
  // Reconciling closes such native leftovers (result: false is expected then), so createConnection cannot collide.
  await sqlite.checkConnectionsConsistency();
  const exists = (await sqlite.isConnection(name, false)).result === true;
  const connection = exists
    ? await sqlite.retrieveConnection(name, false)
    : await sqlite.createConnection(name, false, 'no-encryption', 1, false);
  try {
    if ((await connection.isDBOpen()).result !== true) await connection.open();
    // Clear any transaction a previous page left open before migrations run.
    // The plugin treats this as a no-op without an active transaction, but it needs an open database.
    await connection.rollbackTransaction();
  } catch (error) {
    try {
      await sqlite.closeConnection(name, false);
    } catch (closeError) {
      throw new AggregateError([error, closeError], 'Native SQLite failed to open and close its connection');
    }
    throw error;
  }

  let state: 'open' | 'closing' | 'closed' = 'open';
  let closeInFlight: Promise<void> | undefined;

  async function ensureOpen(): Promise<void> {
    if (state !== 'open') throw new Error(`Native SQLite connection is ${state}`);
  }

  return {
    async execute(sql: string, params: readonly SqlValue[] = []): Promise<void> {
      await ensureOpen();
      if (transactionCommands.begin.test(sql)) {
        assertNoParameters(params);
        await connection.beginTransaction();
      } else if (transactionCommands.commit.test(sql)) {
        assertNoParameters(params);
        await connection.commitTransaction();
      } else if (transactionCommands.rollback.test(sql)) {
        assertNoParameters(params);
        await connection.rollbackTransaction();
      } else if (params.length > 0 || !ddlOrPragma.test(sql)) {
        await connection.run(sql, [...params], false);
      } else {
        await connection.execute(sql, false);
      }
    },
    async query(sql: string, params: readonly SqlValue[] = []): Promise<readonly SqlRow[]> {
      await ensureOpen();
      const result = await connection.query(sql, [...params]);
      if (!Array.isArray(result.values)) throw new Error('Native SQLite returned an invalid query result');
      return result.values.map(normalizeRow);
    },
    close(): Promise<void> {
      if (state === 'closed') return Promise.resolve();
      if (closeInFlight) return closeInFlight;

      state = 'closing';
      closeInFlight = sqlite.closeConnection(name, false).then(
        () => {
          state = 'closed';
        },
        (error: unknown) => {
          state = 'closing';
          throw error;
        },
      ).finally(() => {
        closeInFlight = undefined;
      });
      return closeInFlight;
    },
  };
}

function assertNoParameters(params: readonly SqlValue[]): void {
  if (params.length > 0) throw new Error('SQLite transaction commands cannot take SQL parameters');
}

function normalizeRow(row: unknown): SqlRow {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error('Native SQLite returned an invalid row');
  }
  const normalized: SqlRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
      normalized[key] = value;
    } else {
      throw new Error(`Native SQLite returned an unsupported value for column ${key}`);
    }
  }
  return normalized;
}
