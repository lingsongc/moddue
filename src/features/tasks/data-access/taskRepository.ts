import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createDatabaseConnection } from '../../../data/sqlite/databaseConnection';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { createTaskDocumentStore, type TaskScope } from '../../../sync/taskDocumentStore';
import type { TaskView } from '../../../sync/taskDocument';
import { isConsistentDeadline, isTaskStatus, type Deadline, type TaskRecord, type TaskStatus } from '../domain/task';
/** What a caller supplies; the repository adds the schema version and the local dataset ID. */
export type NewTask = {
  id: string;
  title: string;
  moduleId: string | null;
  category: string;
  status: TaskStatus;
  deadline: Deadline | null;
  createdAt: string;
};
interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
}
interface TaskRepository {
  save(task: NewTask): Promise<TaskRecord>;
  count(): Promise<number>;
  unconfirmedSaves(): Promise<readonly { requestId: string; record: TaskRecord }[]>;
  confirmSave(requestId: string): Promise<void>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue';

export function createTaskRepository(databaseName = defaultDatabaseName, options: TaskRepositoryOptions = {}): TaskRepository {
  const connection = createDatabaseConnection(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));

  return {
    save(task): Promise<TaskRecord> {
      let record: NewTask;
      try {
        record = normalizeTask(task);
      } catch (error) {
        return Promise.reject(error);
      }
      return connection.run(async (database) => {
        const scope = await readScope(database);
        const store = await createTaskDocumentStore(database, scope);
        const { createdAt, ...fields } = record;
        const saved = await store.save({
          requestId: `create:${record.id}`, taskId: record.id,
          command: { kind: 'create', record: { schemaVersion: 1, appDataId: scope.appDataId, ...fields }, createdAt },
        });
        // Notify on every successful save, including exact retries: an earlier commit may
        // have landed without its notification reaching the caller or other tabs.
        notifyChange(databaseName, 'tasks');
        return saved.record;
      });
    },

    count(): Promise<number> {
      return connection.run(readCount);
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

    close(): Promise<void> {
      return connection.close();
    },
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}

function normalizeTask(task: NewTask): NewTask {
  if (typeof task !== 'object' || task === null) throw new Error('Invalid task');
  const { id, title, moduleId, category, status, deadline, createdAt } = task;
  if (typeof id !== 'string' || !id.trim()) throw new Error('Invalid task ID');
  if (typeof title !== 'string' || !title.trim()) throw new Error('Enter a valid task title.');
  if (moduleId !== null && (typeof moduleId !== 'string' || !moduleId.trim())) throw new Error('Invalid module ID');
  if (typeof category !== 'string' || !category.trim()) throw new Error('Invalid task type');
  if (!isTaskStatus(status)) throw new Error('Invalid task status');
  if (deadline !== null && !isConsistentDeadline(deadline)) throw new Error('Invalid task deadline');
  if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) throw new Error('Invalid creation time');
  const normalizedDeadline = deadline && {
    instant: deadline.instant, originalTimezone: deadline.originalTimezone,
    enteredDate: deadline.enteredDate, enteredTime: deadline.enteredTime,
  };
  return { id, title: title.trim(), moduleId, category, status, deadline: normalizedDeadline, createdAt };
}
async function readScope(executor: SqlExecutor): Promise<TaskScope> {
  const columns = await executor.query('PRAGMA table_info(app_data)');
  if (!columns.some(column => column.name === 'generation')) {
    throw new Error('Reset the development database to use the current task storage schema.');
  }
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id.trim()
    || !Number.isSafeInteger(rows[0].generation) || Number(rows[0].generation) < 1) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}
async function readCount(executor: SqlExecutor): Promise<number> {
  const scope = await readScope(executor);
  const rows = await executor.query('SELECT COUNT(*) AS count FROM sync_task_views WHERE app_data_id=? AND generation=? AND deleted=0',
    [scope.appDataId, scope.generation]);
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('SQLite returned an invalid task count');
  }
  return count;
}
