// Task repository over the local database: saves new tasks, counts live tasks and tracks which saves the user has seen confirmed.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createManagedDatabase, type ManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { readLocalScope } from '../../../sync/localRecords';
import type { RecordView } from '../../../sync/recordDocument';
import { createRecordDocumentStore } from '../../../sync/recordDocumentStore';
import * as v from 'valibot';
import { newTaskSchema, type NewTask, type TaskRecord } from '../domain/task';

export type { NewTask } from '../domain/task';
interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  // An existing managed database to share, so one page never opens the same database twice.
  managedDatabase?: ManagedDatabase;
}
interface TaskRepository {
  save(task: NewTask): Promise<TaskRecord>;
  count(): Promise<number>;
  unconfirmedSaves(): Promise<readonly { requestId: string; record: TaskRecord }[]>;
  confirmSave(requestId: string): Promise<void>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
  subscribeSaves(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue';

export function createTaskRepository(databaseName = defaultDatabaseName, options: TaskRepositoryOptions = {}): TaskRepository {
  const managedDatabase = options.managedDatabase
    ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();

  return {
    save(task): Promise<TaskRecord> {
      let record: NewTask;
      try {
        record = v.parse(newTaskSchema, task);
      } catch (error) {
        return Promise.reject(error);
      }
      return managedDatabase.run(async (database) => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const saved = await store.save({
          requestId: `create:${record.id}`, type: 'task', id: record.id,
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
      return managedDatabase.run(readCount);
    },

    unconfirmedSaves() {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const rows = await database.query(`SELECT r.request_id, r.result FROM sync_record_receipts r
          LEFT JOIN task_save_confirmations c ON c.app_data_id=r.app_data_id
            AND c.generation=r.generation AND c.request_id=r.request_id
          WHERE r.app_data_id=? AND r.generation=? AND r.entity_type='task' AND r.request_id LIKE 'create:%'
            AND c.request_id IS NULL ORDER BY r.request_id`, [scope.appDataId, scope.generation]);
        return rows.map(row => ({ requestId: String(row.request_id), record: (JSON.parse(String(row.result)) as RecordView<'task'>).record }));
      });
    },

    confirmSave(requestId) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        await database.execute(`INSERT OR IGNORE INTO task_save_confirmations
          SELECT app_data_id, generation, request_id FROM sync_record_receipts
          WHERE app_data_id=? AND generation=? AND request_id=? AND entity_type='task' AND request_id LIKE 'create:%'`,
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
      return managedDatabase.close();
    },
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}

async function readCount(executor: SqlExecutor): Promise<number> {
  const scope = await readLocalScope(executor);
  const rows = await executor.query("SELECT COUNT(*) AS count FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type='task' AND deleted=0",
    [scope.appDataId, scope.generation]);
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('SQLite returned an invalid task count');
  }
  return count;
}
