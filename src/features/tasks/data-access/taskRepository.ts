import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import type { Database, SqlExecutor, SqlRow } from '../../../data/sqlite/sqlTypes';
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
export interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
}
export interface TaskRepository {
  save(task: NewTask): Promise<TaskRecord>;
  count(): Promise<number>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue';

export function createTaskRepository(databaseName = defaultDatabaseName, options: TaskRepositoryOptions = {}): TaskRepository {
  let connectionPromise: Promise<Database> | undefined;
  let pendingCleanup: { database: Database; connection: Promise<Database> } | undefined;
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

    // Startup cleanup belongs to openDatabase; do not cache a rejected opening promise.
    const opening = (options.openDatabase ?? openDefaultDatabase)(databaseName);
    connectionPromise = opening;
    void opening.catch(() => {
      if (connectionPromise === opening) connectionPromise = undefined;
    });
    return opening;
  }

  async function retryPendingCleanup(): Promise<void> {
    if (cleanupPromise) return cleanupPromise;
    const cleanup = pendingCleanup;
    if (!cleanup) return;

    const attempt = (async () => {
      await cleanup.database.close();
      if (pendingCleanup !== cleanup) return;
      pendingCleanup = undefined;
      if (connectionPromise === cleanup.connection) connectionPromise = undefined;
    })();
    cleanupPromise = attempt;
    try {
      await attempt;
    } finally {
      if (cleanupPromise === attempt) cleanupPromise = undefined;
    }
  }

  async function retainAndClose(database: Database, connection: Promise<Database>): Promise<void> {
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
    save(task): Promise<TaskRecord> {
      let record: NewTask;
      try {
        record = normalizeTask(task);
      } catch (error) {
        return Promise.reject(error);
      }
      return enqueue(async () => {
        const database = await getDatabase();
        try {
          const result = await database.transaction(async (tx) => saveInTransaction(tx, record));
          // Notify on every successful save, including exact retries: an earlier commit may
          // have landed without its notification reaching the caller or other tabs.
          notifyChange(databaseName, 'tasks');
          return result.task;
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
  // Fixed key order keeps the stored operation JSON identical for an exact retry.
  const normalizedDeadline = deadline && {
    instant: deadline.instant, originalTimezone: deadline.originalTimezone,
    enteredDate: deadline.enteredDate, enteredTime: deadline.enteredTime,
  };
  return { id, title: title.trim(), moduleId, category, status, deadline: normalizedDeadline, createdAt };
}
async function saveInTransaction(tx: SqlExecutor, task: NewTask): Promise<{ task: TaskRecord; changed: boolean }> {
  const taskRows = await tx.query(`SELECT ${taskColumns} FROM tasks WHERE id = ?`, [task.id]);
  const operationRows = await tx.query('SELECT id, type, task_json FROM pending_operations WHERE id = ?', [task.id]);
  if (taskRows.length > 1 || operationRows.length > 1) throw new Error(`Task ${task.id} has duplicate local rows`);
  if (taskRows.length !== operationRows.length) throw new Error(`Task ${task.id} has an orphan task or pending operation`);
  const appDataId = await readAppDataId(tx);
  const record: TaskRecord = {
    schemaVersion: 1, id: task.id, appDataId, moduleId: task.moduleId, title: task.title,
    category: task.category, status: task.status, deadline: task.deadline,
  };
  const operation = JSON.stringify({ task: record, createdAt: task.createdAt });
  if (taskRows.length === 1) {
    if (!matchesTaskRow(taskRows[0], record, task.createdAt) || !matchesOperationRow(operationRows[0], operation)) {
      throw new Error(`Task ID ${task.id} conflicts with existing local data`);
    }
    return { task: record, changed: false };
  }
  const { deadline } = record;
  await tx.execute(
    `INSERT INTO tasks (id, app_data_id, module_id, title, category, status, deadline_instant, deadline_timezone,
      deadline_date, deadline_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [record.id, appDataId, record.moduleId, record.title, record.category, record.status, deadline?.instant ?? null,
      deadline?.originalTimezone ?? null, deadline?.enteredDate ?? null, deadline?.enteredTime ?? null, task.createdAt],
  );
  await tx.execute('INSERT INTO pending_operations (id, type, task_json) VALUES (?, ?, ?)', [record.id, 'create-task', operation]);
  return { task: record, changed: true };
}
const taskColumns = 'id, app_data_id, module_id, title, category, status, deadline_instant, deadline_timezone, deadline_date, deadline_time, created_at';
async function readAppDataId(executor: SqlExecutor): Promise<string> {
  const rows = await executor.query('SELECT id FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id) throw new Error('Local dataset ID is missing');
  return rows[0].id;
}
async function readCount(executor: SqlExecutor): Promise<number> {
  const rows = await executor.query('SELECT COUNT(*) AS count FROM tasks');
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('SQLite returned an invalid task count');
  }
  return count;
}
function matchesTaskRow(row: SqlRow, task: TaskRecord, createdAt: string): boolean {
  const { deadline } = task;
  return row.id === task.id && row.app_data_id === task.appDataId && row.module_id === task.moduleId
    && row.title === task.title && row.category === task.category && row.status === task.status
    && row.deadline_instant === (deadline?.instant ?? null) && row.deadline_timezone === (deadline?.originalTimezone ?? null)
    && row.deadline_date === (deadline?.enteredDate ?? null) && row.deadline_time === (deadline?.enteredTime ?? null)
    && row.created_at === createdAt;
}
function matchesOperationRow(row: SqlRow, operation: string): boolean {
  return row.type === 'create-task' && row.task_json === operation;
}