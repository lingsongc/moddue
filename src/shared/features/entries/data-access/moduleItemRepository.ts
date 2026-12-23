// Storage shared by tasks, events, files and notes, which belong to a module or to General: scoped list and detail queries, atomic
// record edits, restoring and save notifications.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createManagedDatabase, type ManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { checkPlaceLive, placeOf, readLiveRecords } from '../../../sync/liveRecords';
import { readPlacement, type Place } from '../../../sync/placement';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import type { RecordEdit, RecordView } from '../../../sync/recordDocument';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../../sync/recordDocumentStore';
import { readRecordVersions, type RecordVersion } from '../../../sync/recordVersions';
import type { SyncedRecords } from '../../../sync/recordKinds';
import * as v from 'valibot';
import { moduleRecordSchema, type ModuleRecord } from '../../academic/domain/academicRecords';

export type ModuleItemType = 'task' | 'event' | 'attachment' | 'note';
const itemNames: Record<ModuleItemType, string> = { task: 'Task', event: 'Event', attachment: 'File', note: 'Note' };
export type ListedItem<T extends ModuleItemType> = {
  record: SyncedRecords[T];
  createdAt: number;
  /** Every value of each field that devices changed differently; absent when nothing conflicts. */
  conflicts?: RecordView['conflicts'];
};
// An item counts as deleted while it, its module or a folder above it is deleted.
export type EditableItem<T extends ModuleItemType> = ListedItem<T> & { context: Uint8Array;
  deleted: boolean;
  /** The conflicting values grouped by device; absent when nothing conflicts. */
  versions?: RecordVersion[];
};
export interface ModuleItemRepositoryOptions {
  openDatabase?: (name: string) => Promise<Database>;
  // An existing managed database to share, so one page never opens the same database twice.
  managedDatabase?: ManagedDatabase;
}
export interface ModuleItemRepository<T extends ModuleItemType, NewItem> {
  save(item: NewItem): Promise<SyncedRecords[T]>;
  list(): Promise<{ items: ListedItem<T>[]; modules: ModuleRecord[] }>;
  load(id: string): Promise<EditableItem<T> | null>;
  change(item: EditableItem<T>, edit: RecordEdit, requestId: string): Promise<SyncedRecords[T]>;
  restore(id: string): Promise<SyncedRecords[T]>;
  count(): Promise<number>;
  unconfirmedSaves(): Promise<readonly { requestId: string; record: SyncedRecords[T] }[]>;
  confirmSave(requestId: string): Promise<void>;
  close(): Promise<void>;
  subscribe(listener: () => void): () => void;
  subscribeSaves(listener: () => void): () => void;
}

const defaultDatabaseName = 'moddue';

export function createModuleItemRepository<T extends ModuleItemType, NewItem extends { id: string; moduleId: string | null; folderId?: string | null }>(
  type: T, newItemSchema: v.GenericSchema<NewItem, NewItem>, databaseName = defaultDatabaseName,
  options: ModuleItemRepositoryOptions = {}): ModuleItemRepository<T, NewItem> {
  const managedDatabase = options.managedDatabase
    ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();
  // An item's creation time never changes, so each document is opened for it only once.
  const creationTimes = new Map<string, number>();
  async function creationTime(store: RecordDocumentStore, scope: RecordScope, id: string): Promise<number> {
    const key = JSON.stringify([scope.appDataId, scope.generation, id]);
    const known = creationTimes.get(key);
    if (known !== undefined) return known;
    const time = await store.creationTime(type, id);
    creationTimes.set(key, time);
    return time;
  }
  const notifySaved = () => {
    notifyChange(databaseName, `${type}s`);
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };

  return {
    save(item) {
      let record: NewItem;
      try {
        record = v.parse(newItemSchema, item);
      } catch (error) {
        return Promise.reject(error);
      }
      return managedDatabase.run(async (database) => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const [saved] = await database.transaction(async tx => {
          checkPlaceLive(await readPlacement(tx, scope), record);
          return store.saveAllInTransaction(tx, [{
            requestId: `create:${record.id}`, type, id: record.id,
            command: { kind: 'create', record: { schemaVersion: 1, appDataId: scope.appDataId, ...record } as unknown as SyncedRecords[T] },
          }]);
        }) as RecordView<T>[];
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
        const placement = await readPlacement(database, scope);
        const views = (await store.list(type)).filter(view => !view.deleted && !placement.isDeleted(placeOf(view.record))
          && (view.record.moduleId === null || moduleIds.has(view.record.moduleId)));
        const items: ListedItem<T>[] = [];
        for (const view of views) {
          items.push({ record: view.record, createdAt: await creationTime(store, scope, view.record.id), ...conflictsIn(view) });
        }
        return { items, modules };
      });
    },

    load(id) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const stored = await store.read(type, id);
        if (!stored) return null;
        const { record, deleted } = stored.view;
        const versions = await readRecordVersions(database, scope, type, stored.bytes);
        return { record, ...conflictsIn(stored.view), ...(versions.length > 0 && { versions }), context: stored.bytes, createdAt: await creationTime(store, scope, id),
          deleted: deleted || (await readPlacement(database, scope)).isDeleted(placeOf(record)) };
      });
    },

    change(item, edit, requestId) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const [result] = await database.transaction(async tx => {
          if (edit.kind === 'patch') {
            checkPlaceLive(await readPlacement(tx, scope), { ...await storedPlace(tx, scope, type, item.record.id), ...edit.fields });
          }
          return store.saveAllInTransaction(tx, [{ requestId, type, id: item.record.id,
            command: { kind: 'change', context: item.context, edit } }]);
        }) as RecordView<T>[];
        notifySaved();
        return result.record;
      });
    },

    // Restores the latest stored version, and moves it out of what is still deleted: to its module's top level, or to
    // General when the module is deleted. An item that is already
    // live is left as it is, so a restore that failed between the two saves can simply be retried.
    restore(id) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const read = async () => {
          const found = await store.read(type, id);
          if (!found) throw new Error(`${itemNames[type]} is missing`);
          return found;
        };
        let stored = await read();
        const change = async (edit: RecordEdit) => {
          await store.save({ requestId: crypto.randomUUID(), type, id, command: { kind: 'change', context: stored.bytes, edit } });
          stored = await read();
        };
        const place = placeOf(stored.view.record);
        const placement = await readPlacement(database, scope);
        const orphaned = placement.isDeleted(place);
        if (!stored.view.deleted && !orphaned) return stored.view.record;
        if (stored.view.deleted) await change({ kind: 'restore' });
        if (orphaned) await change({ kind: 'patch', fields: { ...placement.isModuleDeleted(place.moduleId) && { moduleId: null },
          ...place.folderId !== undefined && { folderId: null } } });
        notifySaved();
        return stored.view.record;
      });
    },

    count(): Promise<number> {
      return managedDatabase.run(async database =>
        (await readLiveRecords(database, await readLocalScope(database))).filter(live => live.type === type).length);
    },

    unconfirmedSaves() {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const rows = await database.query(`SELECT r.request_id, r.result FROM sync_record_receipts r
          LEFT JOIN task_save_confirmations c ON c.app_data_id=r.app_data_id
            AND c.generation=r.generation AND c.request_id=r.request_id
          WHERE r.app_data_id=? AND r.generation=? AND r.entity_type=? AND r.request_id LIKE 'create:%'
            AND c.request_id IS NULL ORDER BY r.request_id`, [scope.appDataId, scope.generation, type]);
        return rows.map(row => ({ requestId: String(row.request_id), record: (JSON.parse(String(row.result)) as RecordView<T>).record }));
      });
    },

    confirmSave(requestId) {
      return managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        await database.execute(`INSERT OR IGNORE INTO task_save_confirmations
          SELECT app_data_id, generation, request_id FROM sync_record_receipts
          WHERE app_data_id=? AND generation=? AND request_id=? AND entity_type=? AND request_id LIKE 'create:%'`,
        [scope.appDataId, scope.generation, requestId, type]);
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

function conflictsIn({ conflicts }: RecordView): Pick<ListedItem<ModuleItemType>, 'conflicts'> {
  return Object.keys(conflicts).length > 0 ? { conflicts } : {};
}

async function storedPlace(executor: SqlExecutor, scope: RecordScope, type: ModuleItemType, id: string): Promise<Place> {
  const [row] = await executor.query(`SELECT record_json FROM sync_record_views
    WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?`, [scope.appDataId, scope.generation, type, id]);
  return row ? placeOf(JSON.parse(String(row.record_json)) as Place) : { moduleId: null };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}
