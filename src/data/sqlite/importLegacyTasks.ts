import type { Database } from './types';
import { notifyChange } from '../changes';

const legacyDatabaseName = 'moddue-task-prototype';
const importMarker = 'legacy-task-prototype-v1';
const importComplete = 'complete';

export interface LegacyTask {
  id: string;
  title: string;
  createdAt: string;
}

export interface LegacyPendingOperation {
  id: string;
  type: 'create-task';
  task: LegacyTask;
}

export interface LegacyTaskData {
  tasks: readonly unknown[];
  pendingOperations: readonly unknown[];
}

export type ReadLegacyTasks = () => Promise<LegacyTaskData | null>;

export async function importLegacyTasks(
  database: Database,
  readLegacy: ReadLegacyTasks = readLegacyPrototypeTasks,
  databaseName = 'moddue-sqlite-prototype',
): Promise<boolean> {
  const priorMarker = await database.query('SELECT value FROM local_metadata WHERE key = ?', [importMarker]);
  if (priorMarker.length > 0) {
    assertValidMarker(priorMarker[0].value);
    return false;
  }

  const source = await readLegacy();
  if (!source) return false;
  const records = validateLegacyData(source);

  const imported = await database.transaction(async (tx) => {
    const marker = await tx.query('SELECT value FROM local_metadata WHERE key = ?', [importMarker]);
    if (marker.length > 0) {
      assertValidMarker(marker[0].value);
      return false;
    }

    for (const task of records) {
      const taskRows = await tx.query('SELECT id FROM tasks WHERE id = ?', [task.id]);
      const operationRows = await tx.query('SELECT id FROM pending_operations WHERE id = ?', [task.id]);
      if (taskRows.length > 0 || operationRows.length > 0) {
        throw new Error(`Legacy task ${task.id} conflicts with existing local data`);
      }
    }

    for (const task of records) {
      await tx.execute('INSERT INTO tasks (id, title, created_at) VALUES (?, ?, ?)', [task.id, task.title, task.createdAt]);
      await tx.execute('INSERT INTO pending_operations (id, type, task_json) VALUES (?, ?, ?)', [task.id, 'create-task', JSON.stringify(task)]);
    }
    await tx.execute('INSERT INTO local_metadata (key, value) VALUES (?, ?)', [importMarker, importComplete]);
    return true;
  });
  if (imported) notifyChange(databaseName, 'tasks');
  return imported;
}

export async function readLegacyPrototypeTasks(databaseName = legacyDatabaseName): Promise<LegacyTaskData | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (typeof indexedDB.databases !== 'function') {
    throw new Error('Cannot safely check for legacy task data in this browser');
  }

  const databases = await indexedDB.databases();
  if (!databases.some((database) => database.name === databaseName)) return null;
  const database = await openExistingLegacyDatabase(databaseName);
  try {
    if (!database.objectStoreNames.contains('tasks') || !database.objectStoreNames.contains('pendingOperations')) {
      throw new Error('Legacy task database is incomplete');
    }
    return await readLegacyStores(database);
  } finally {
    database.close();
  }
}

function validateLegacyData(source: LegacyTaskData): LegacyTask[] {
  if (!Array.isArray(source.tasks) || !Array.isArray(source.pendingOperations)) {
    throw new Error('Legacy task data is incomplete');
  }

  const tasks = source.tasks.map(validateLegacyTask);
  const taskById = new Map<string, LegacyTask>();
  for (const task of tasks) {
    if (taskById.has(task.id)) throw new Error(`Legacy task ID ${task.id} is duplicated`);
    taskById.set(task.id, task);
  }

  const operations = new Map<string, LegacyTask>();
  for (const value of source.pendingOperations) {
    if (!isRecord(value) || !hasExactKeys(value, ['id', 'type', 'task']) || value.type !== 'create-task') {
      throw new Error('Legacy pending operation is invalid');
    }
    const id = requireNonemptyString(value.id, 'pending operation ID');
    if (operations.has(id)) throw new Error(`Legacy pending operation ID ${id} is duplicated`);
    const operationTask = validateLegacyTask(value.task);
    if (operationTask.id !== id) throw new Error(`Legacy pending operation ${id} has a mismatched task ID`);
    operations.set(id, operationTask);
  }

  if (taskById.size !== operations.size) throw new Error('Legacy task and pending operation sets do not match');
  for (const [id, task] of taskById) {
    const operationTask = operations.get(id);
    if (!operationTask || !sameTask(task, operationTask)) throw new Error(`Legacy task ${id} has a missing or conflicting pending operation`);
  }
  return tasks;
}

function validateLegacyTask(value: unknown): LegacyTask {
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'title', 'createdAt'])) throw new Error('Legacy task record is invalid');
  const id = requireNonemptyString(value.id, 'task ID');
  const title = requireNonemptyString(value.title, 'task title');
  const createdAt = requireNonemptyString(value.createdAt, 'task timestamp');
  if (!Number.isFinite(Date.parse(createdAt))) throw new Error(`Legacy task ${id} has an invalid timestamp`);
  return { id, title, createdAt };
}

function sameTask(left: LegacyTask, right: LegacyTask): boolean {
  return left.id === right.id && left.title === right.title && left.createdAt === right.createdAt;
}

function requireNonemptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Legacy ${label} is invalid`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function assertValidMarker(value: unknown): void {
  if (value !== importComplete) throw new Error('Legacy task import marker is invalid');
}

function openExistingLegacyDatabase(databaseName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName);
    let settled = false;
    request.onupgradeneeded = () => {
      settled = true;
      request.transaction?.abort();
      reject(new Error('Legacy task database disappeared before it could be read'));
    };
    request.onsuccess = () => {
      if (settled) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => {
      if (!settled) reject(request.error ?? new Error('Could not read legacy task database'));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('Close other Moddue tabs and retry legacy task import'));
    };
  });
}

function readLegacyStores(database: IDBDatabase): Promise<LegacyTaskData> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['tasks', 'pendingOperations'], 'readonly');
    const taskRequest = transaction.objectStore('tasks').getAll();
    const operationRequest = transaction.objectStore('pendingOperations').getAll();
    let tasks: unknown[] | undefined;
    let pendingOperations: unknown[] | undefined;
    taskRequest.onsuccess = () => { tasks = taskRequest.result; };
    operationRequest.onsuccess = () => { pendingOperations = operationRequest.result; };
    transaction.oncomplete = () => {
      if (!tasks || !pendingOperations) reject(new Error('Legacy task database returned incomplete records'));
      else resolve({ tasks, pendingOperations });
    };
    transaction.onabort = () => reject(transaction.error ?? new Error('Could not read legacy task data'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not read legacy task data'));
  });
}
