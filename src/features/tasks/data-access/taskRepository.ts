// Task repository over the local database: saves new tasks, counts live tasks and tracks which saves the user has seen confirmed.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createDatabaseConnection, type DatabaseConnection } from '../../../data/sqlite/databaseConnection';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { createTaskDocumentStore, type TaskScope } from '../../../sync/taskDocumentStore';
import type { TaskView } from '../../../sync/taskDocument';
import * as v from 'valibot';
import { newTaskSchema, type NewTask, type TaskRecord } from '../domain/task';

export type { NewTask } from '../domain/task';
interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  // An existing connection to share, so one page never holds two connections to the same database.
  connection?: DatabaseConnection;
}
interface TaskRepository {
  save(task: NewTask): Promise<TaskRecord>;
  count(): Promise<number>;
  pendingUploads(): Promise<number>;
  unconfirmedSaves(): Promise<readonly { requestId: string; record: TaskRecord }[]>;
  confirmSave(requestId: string): Promise<void>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
  subscribeSaves(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue';

export function createTaskRepository(databaseName = defaultDatabaseName, options: TaskRepositoryOptions = {}): TaskRepository {
  const connection = options.connection
    ?? createDatabaseConnection(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();

  return {
    save(task): Promise<TaskRecord> {
      let record: NewTask;
      try {
        record = v.parse(newTaskSchema, task);
      } catch (error) {
        return Promise.reject(error);
      }
      return connection.run(async (database) => {
        const scope = await readScope(database);
        const store = await createTaskDocumentStore(database, scope);
        const saved = await store.save({
          requestId: `create:${record.id}`, taskId: record.id,
          command: { kind: 'create', record: { schemaVersion: 1, appDataId: scope.appDataId, ...record } },
        });
        // Notify on every successful save, including exact retries: an earlier commit may
        // have landed without its notification reaching the caller or other tabs.
        notifyChange(databaseName, 'tasks');
        for (const listener of saveListeners) {
          try { listener(); } catch { /* A save listener cannot undo a committed write. */ }
        }
        return saved.record;
      });
    },

    count(): Promise<number> {
      return connection.run(readCount);
    },

    pendingUploads(): Promise<number> {
      return connection.run(readPendingUploads);
    },

    unconfirmedSaves() {
      return connection.run(async database => {
        const scope = await readScope(database);
        const rows = await database.query(`SELECT r.request_id, r.result FROM sync_task_receipts r
          LEFT JOIN task_save_confirmations c ON c.app_data_id=r.app_data_id
            AND c.generation=r.generation AND c.request_id=r.request_id
          WHERE r.app_data_id=? AND r.generation=? AND r.request_id LIKE 'create:%'
            AND c.request_id IS NULL ORDER BY r.request_id`, [scope.appDataId, scope.generation]);
        return rows.map(row => ({ requestId: String(row.request_id), record: (JSON.parse(String(row.result)) as TaskView).record }));
      });
    },

    confirmSave(requestId) {
      return connection.run(async database => {
        const scope = await readScope(database);
        await database.execute(`INSERT OR IGNORE INTO task_save_confirmations
          SELECT app_data_id, generation, request_id FROM sync_task_receipts
          WHERE app_data_id=? AND generation=? AND request_id=? AND request_id LIKE 'create:%'`,
        [scope.appDataId, scope.generation, requestId]);
      });
    },

    subscribe(listener): () => void {
      return subscribeToChanges(databaseName, listener);
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },

    close(): Promise<void> {
      return connection.close();
    },
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}

async function readScope(executor: SqlExecutor): Promise<TaskScope> {
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id.trim()
    || !Number.isSafeInteger(rows[0].generation) || Number(rows[0].generation) < 1) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}

async function readCount(executor: SqlExecutor): Promise<number> {
  return countInScope(executor, 'SELECT COUNT(*) AS count FROM sync_task_views WHERE app_data_id=? AND generation=? AND deleted=0');
}

async function readPendingUploads(executor: SqlExecutor): Promise<number> {
  return countInScope(executor, 'SELECT COUNT(*) AS count FROM sync_task_uploads WHERE app_data_id=? AND generation=?');
}

async function countInScope(executor: SqlExecutor, sql: string): Promise<number> {
  const scope = await readScope(executor);
  const rows = await executor.query(sql, [scope.appDataId, scope.generation]);
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('SQLite returned an invalid task count');
  }
  return count;
}
