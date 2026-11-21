import { notifyChange, subscribeToChanges } from '../../../data/changes';
import { importLegacyTasks } from '../../../data/sqlite/importLegacyTasks';
import type { Database, SqlExecutor, SqlRow } from '../../../data/sqlite/types';

export type PrototypeTask = {
  id: string;
  title: string;
  createdAt: string;
};

export interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  importLegacy?: (database: Database) => Promise<unknown>;
  /** Receives a legacy import failure that did not block startup. Defaults to a console warning. */
  onImportError?: (error: unknown) => void;
}

export interface TaskRepository {
  save(task: PrototypeTask): Promise<number>;
  count(): Promise<number>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue-sqlite-prototype';

export function createTaskRepository(databaseName = defaultDatabaseName, options: TaskRepositoryOptions = {}): TaskRepository {
  let connectionPromise: Promise<Database> | undefined;
  let pendingCleanup: { database: Database; connection: Promise<Database> | undefined } | undefined;
  let cleanupPromise: Promise<void> | undefined;
  let queue: Promise<void> = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function getDatabase(): Promise<Database> {
    await retryPendingCleanup();
    if (connectionPromise) return connectionPromise;

    const opening = (async () => {
      let database: Database | undefined;
      try {
        database = await (options.openDatabase ?? openDefaultDatabase)(databaseName);
        // One legacy import attempt per open. A failed import is retried on the next open
        // (next launch or reload, or after close() or an unusable connection is discarded).
        try {
          if (options.importLegacy) await options.importLegacy(database);
          else if (databaseName === defaultDatabaseName) await importLegacyTasks(database, undefined, databaseName);
        } catch (importError) {
          // Keep local saves working when the connection survived the failed import.
          if (!(await isUsable(database))) throw importError;
          reportImportError(importError);
        }
        return database;
      } catch (error) {
        if (database) {
          connectionPromise = undefined;
          try { await retainAndClose(database, undefined); } catch (closeError) {
            throw new AggregateError([error, closeError], 'Task database startup failed and could not close');
          }
        }
        throw error;
      }
    })();
    connectionPromise = opening;
    void opening.catch(() => {
      if (connectionPromise === opening) connectionPromise = undefined;
    });
    return opening;
  }

  // Reports a non-blocking import failure; a throwing reporter must not affect startup.
  function reportImportError(error: unknown): void {
    try {
      if (options.onImportError) options.onImportError(error);
      else console.warn('Legacy task import failed; it will be retried on the next start.', error);
    } catch { /* Ignore reporter failures so startup still resolves. */ }
  }

  async function retryPendingCleanup(): Promise<void> {
    if (cleanupPromise) return cleanupPromise;
    const cleanup = pendingCleanup;
    if (!cleanup) return;

    const attempt = (async () => {
      await cleanup.database.close();
      if (pendingCleanup !== cleanup) return;
      pendingCleanup = undefined;
      if (cleanup.connection && connectionPromise === cleanup.connection) connectionPromise = undefined;
    })();
    cleanupPromise = attempt;
    try {
      await attempt;
    } finally {
      if (cleanupPromise === attempt) cleanupPromise = undefined;
    }
  }

  async function retainAndClose(database: Database, connection: Promise<Database> | undefined): Promise<void> {
    pendingCleanup = { database, connection };
    await retryPendingCleanup();
  }

  async function discardDatabase(database: Database): Promise<void> {
    const current = connectionPromise;
    if (!current) return;
    try {
      if (await current !== database) return;
      await retainAndClose(database, current);
    } catch { /* Retain the handle for cleanup before any later connection is opened. */ }
  }

  async function discardIfUnusable(database: Database): Promise<void> {
    try {
      await database.query('SELECT 1');
    } catch {
      await discardDatabase(database);
    }
  }

  return {
    save(task): Promise<number> {
      const record = normalizeTask(task);
      return enqueue(async () => {
        const database = await getDatabase();
        try {
          const result = await database.transaction(async (tx) => saveInTransaction(tx, record));
          // Notify on every successful save, including exact retries: an earlier commit may
          // have landed without its notification reaching the caller or other tabs.
          notifyChange(databaseName, 'tasks');
          return result.count;
        } catch (error) {
          await discardIfUnusable(database);
          throw error;
        }
      });
    },

    count(): Promise<number> {
      return enqueue(async () => {
        const database = await getDatabase();
        try {
          return await readCount(database);
        } catch (error) {
          await discardIfUnusable(database);
          throw error;
        }
      });
    },

    subscribe(listener): () => void {
      return subscribeToChanges(databaseName, listener);
    },

    close(): Promise<void> {
      return enqueue(async () => {
        await retryPendingCleanup();
        const current = connectionPromise;
        if (!current) return;
        const database = await current;
        await retainAndClose(database, current);
      });
    },
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}

function normalizeTask(task: PrototypeTask): PrototypeTask {
  if (typeof task?.id !== 'string' || !task.id.trim()
    || typeof task.title !== 'string' || !task.title.trim()
    || typeof task.createdAt !== 'string' || !Number.isFinite(Date.parse(task.createdAt))) {
    throw new Error('Enter a valid task title.');
  }
  return { id: task.id, title: task.title.trim(), createdAt: task.createdAt };
}

async function saveInTransaction(tx: SqlExecutor, task: PrototypeTask): Promise<{ count: number; changed: boolean }> {
  const taskRows = await tx.query('SELECT id, title, created_at FROM tasks WHERE id = ?', [task.id]);
  const operationRows = await tx.query('SELECT id, type, task_json FROM pending_operations WHERE id = ?', [task.id]);

  if (taskRows.length > 1 || operationRows.length > 1) throw new Error(`Task ${task.id} has duplicate local rows`);
  if (taskRows.length !== operationRows.length) throw new Error(`Task ${task.id} has an orphan task or pending operation`);
  if (taskRows.length === 1) {
    if (!matchesTaskRow(taskRows[0], task) || !matchesOperationRow(operationRows[0], task)) {
      throw new Error(`Task ID ${task.id} conflicts with existing local data`);
    }
    return { count: await readCount(tx), changed: false };
  }

  await tx.execute('INSERT INTO tasks (id, title, created_at) VALUES (?, ?, ?)', [task.id, task.title, task.createdAt]);
  await tx.execute('INSERT INTO pending_operations (id, type, task_json) VALUES (?, ?, ?)', [task.id, 'create-task', JSON.stringify(task)]);
  return { count: await readCount(tx), changed: true };
}

// Probes whether a connection still accepts statements.
async function isUsable(database: Database): Promise<boolean> {
  try {
    await database.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

async function readCount(executor: SqlExecutor): Promise<number> {
  const rows = await executor.query('SELECT COUNT(*) AS count FROM tasks');
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('SQLite returned an invalid task count');
  }
  return count;
}

function matchesTaskRow(row: SqlRow, task: PrototypeTask): boolean {
  return row.id === task.id && row.title === task.title && row.created_at === task.createdAt;
}

function matchesOperationRow(row: SqlRow, task: PrototypeTask): boolean {
  if (row.id !== task.id || row.type !== 'create-task' || typeof row.task_json !== 'string') return false;
  try {
    const stored = JSON.parse(row.task_json) as unknown;
    if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return false;
    const record = stored as Record<string, unknown>;
    return Object.keys(record).length === 3
      && record.id === task.id
      && record.title === task.title
      && record.createdAt === task.createdAt;
  } catch {
    return false;
  }
}
