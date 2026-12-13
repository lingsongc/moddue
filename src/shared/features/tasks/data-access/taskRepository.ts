// Task persistence and scoped list/detail queries, with atomic record edits and save notifications.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createManagedDatabase, type ManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { isModuleDeleted, ModuleDeletedError, readLiveRecords } from '../../../sync/liveRecords';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import type { RecordEdit, RecordView } from '../../../sync/recordDocument';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../../sync/recordDocumentStore';
import * as v from 'valibot';
import { newTaskSchema, type NewTask, type TaskRecord } from '../domain/task';
import { moduleRecordSchema, type ModuleRecord } from '../../academic/domain/academicRecords';

export type { NewTask } from '../domain/task';
export type ListedTask = { record: TaskRecord; createdAt: number };
// A task counts as deleted while it, or the module it belongs to, is deleted.
export type EditableTask = ListedTask & { context: Uint8Array; deleted: boolean };
export type TaskListData = { tasks: ListedTask[]; modules: ModuleRecord[] };
interface TaskRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  // An existing managed database to share, so one page never opens the same database twice.
  managedDatabase?: ManagedDatabase;
}
export interface TaskRepository {
  save(task: NewTask): Promise<TaskRecord>;
  list(): Promise<TaskListData>;
  load(id: string): Promise<EditableTask | null>;
  change(task: EditableTask, edit: RecordEdit, requestId: string): Promise<TaskRecord>;
  restore(id: string): Promise<TaskRecord>;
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
  // A task's creation time never changes, so each document is opened for it only once.
  const creationTimes = new Map<string, number>();
  async function creationTime(store: RecordDocumentStore, scope: RecordScope, id: string): Promise<number> {
    const key = JSON.stringify([scope.appDataId, scope.generation, id]);
    const known = creationTimes.get(key);
    if (known !== undefined) return known;
    const time = await store.creationTime('task', id);
    creationTimes.set(key, time);
    return time;
  }
  const notifySaved = () => {
    notifyChange(databaseName, 'tasks');
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };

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
        const [saved] = await database.transaction(async tx => {
          if (await isModuleDeleted(tx, scope, record.moduleId)) throw new ModuleDeletedError();
          return store.saveAllInTransaction(tx, [{
            requestId: `create:${record.id}`, type: 'task', id: record.id,
            command: { kind: 'create', record: { schemaVersion: 1, appDataId: scope.appDataId, ...record } },
          }]);
        }) as RecordView<'task'>[];
        // Notify on every successful save, including exact retries: an earlier commit may
        // have landed without its notification reaching the caller or other tabs.
        notifySaved();
        return saved.record;
      });
    },

    list() {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const [current] = await database.query('SELECT handbook_id FROM current_handbook WHERE app_data_id=? AND generation=?',
          [scope.appDataId, scope.generation]);
        const modules = (await store.list('module')).filter(view => !view.deleted && view.record.handbookId === current?.handbook_id)
          .map(view => v.parse(moduleRecordSchema, view.record));
        const moduleIds = new Set(modules.map(module => module.id));
        const views = (await store.list('task')).filter(view => !view.deleted
          && (view.record.moduleId === null || moduleIds.has(view.record.moduleId)));
        const tasks: ListedTask[] = [];
        for (const view of views) {
          tasks.push({ record: view.record, createdAt: await creationTime(store, scope, view.record.id) });
        }
        return { tasks, modules };
      });
    },

    load(id) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const task = await store.read('task', id);
        if (!task) return null;
        const { record, deleted } = task.view;
        return { record, context: task.bytes, createdAt: await creationTime(store, scope, id),
          deleted: deleted || await isModuleDeleted(database, scope, record.moduleId) };
      });
    },

    change(task, edit, requestId) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const [result] = await database.transaction(async tx => {
          if (edit.kind === 'patch') {
            const moduleId = 'moduleId' in edit.fields ? edit.fields.moduleId as string | null : await storedModuleId(tx, scope, task.record.id);
            if (await isModuleDeleted(tx, scope, moduleId)) throw new ModuleDeletedError();
          }
          return store.saveAllInTransaction(tx, [{ requestId, type: 'task', id: task.record.id,
            command: { kind: 'change', context: task.context, edit } }]);
        }) as RecordView<'task'>[];
        notifySaved();
        return result.record;
      });
    },

    // Restores the latest stored version, and moves it to General when its module is still deleted. A task that is already
    // live is left as it is, so a restore that failed between the two saves can simply be retried.
    restore(id) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const change = async (edit: RecordEdit) => {
          await store.save({ requestId: crypto.randomUUID(), type: 'task', id, command: { kind: 'change', context: stored!.bytes, edit } });
          stored = await store.read('task', id);
        };
        let stored = await store.read('task', id);
        if (!stored) throw new Error('Task is missing');
        const orphaned = await isModuleDeleted(database, scope, stored.view.record.moduleId);
        if (!stored.view.deleted && !orphaned) return stored.view.record;
        if (stored.view.deleted) await change({ kind: 'restore' });
        if (orphaned) await change({ kind: 'patch', fields: { moduleId: null } });
        notifySaved();
        return stored.view.record;
      });
    },

    count(): Promise<number> {
      return managedDatabase.run(async database =>
        (await readLiveRecords(database, await readLocalScope(database))).filter(({ type }) => type === 'task').length);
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

async function storedModuleId(executor: SqlExecutor, scope: RecordScope, taskId: string): Promise<string | null> {
  const [row] = await executor.query(`SELECT record_json FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type='task' AND entity_id=?`, [scope.appDataId, scope.generation, taskId]);
  return row ? (JSON.parse(String(row.record_json)) as TaskRecord).moduleId : null;
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}
