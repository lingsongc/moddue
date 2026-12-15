// One lazily opened database whose operations run one at a time; databaseThrough gives long jobs a view that releases the database between calls.
import type { Database } from './sqlTypes';

export interface ManagedDatabase {
  run<T>(operation: (database: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Opens the database on first use and runs operations one at a time, reopening after it becomes unusable. */
export function createManagedDatabase(open: () => Promise<Database>): ManagedDatabase {
  let database: Database | undefined;
  // Set while a close is unfinished, so a failed close is retried before anything else runs.
  let needsClose = false;
  let queue: Promise<void> = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  // Only called inside the queue, so two opens or closes never overlap.
  async function getDatabase(): Promise<Database> {
    if (needsClose) await closeDatabase();
    database ??= await open();
    return database;
  }

  async function closeDatabase(): Promise<void> {
    if (!database) return;
    needsClose = true;
    await database.close();
    database = undefined;
    needsClose = false;
  }

  async function discardIfUnusable(failed: Database): Promise<void> {
    try {
      await failed.query('SELECT 1');
    } catch {
      try { await closeDatabase(); } catch { /* The next operation retries the close. */ }
    }
  }

  return {
    run(operation) {
      return enqueue(async () => {
        const current = await getDatabase();
        try {
          return await operation(current);
        } catch (error) {
          await discardIfUnusable(current);
          throw error;
        }
      });
    },
    close: () => enqueue(closeDatabase),
  };
}

/** A Database view that runs each call as its own managed operation, so long work never holds the database between steps. */
export function databaseThrough(managedDatabase: ManagedDatabase): Database {
  return {
    execute: (sql, params) => managedDatabase.run(database => database.execute(sql, params)),
    query: (sql, params) => managedDatabase.run(database => database.query(sql, params)),
    transaction: operation => managedDatabase.run(database => database.transaction(operation)),
    // The managed database belongs to the page, so this view never closes it.
    close: () => Promise.resolve(),
  };
}
