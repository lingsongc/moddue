// Folder storage: each folder is a synced record that holds notes, files and other folders of its module by their folder ID.
// Deleting one changes only the folder; everything in it counts as deleted until it is restored.
import * as v from 'valibot';
import { notifyChange } from '../../../data/changeNotifications';
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database } from '../../../data/sqlite/sqlTypes';
import { checkPlaceLive, checkPlaceTakesItems, listedPlace, ModuleDeletedError, placeOf } from '../../../sync/liveRecords';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import { readPlacement, type Placement } from '../../../sync/placement';
import type { RecordEdit } from '../../../sync/recordDocument';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../../sync/recordDocumentStore';
import type { ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import { folderRecordSchema, type FolderRecord } from '../domain/note';

export type NewFolder = { id: string; moduleId: string | null; parentFolderId: string | null; name: string };
export interface FolderRepository {
  create(folder: NewFolder): Promise<FolderRecord>;
  /** Every live folder, wherever it is. */
  list(): Promise<FolderRecord[]>;
  /** Where every folder is, deleted ones included. */
  placement(): Promise<Placement>;
  rename(id: string, name: string): Promise<void>;
  move(id: string, parentFolderId: string | null): Promise<void>;
  remove(id: string): Promise<void>;
  /** Moves the folder to its module's top level when the folder above it is still deleted; refused while its module is. */
  restore(id: string): Promise<void>;
  subscribeSaves(listener: () => void): () => void;
}

export function createFolderRepository(databaseName = 'moddue', options: ModuleItemRepositoryOptions = {}): FolderRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();
  const saved = () => {
    notifyChange(databaseName, 'folders');
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };
  const run = <T>(work: (store: RecordDocumentStore, scope: RecordScope, database: Database) => Promise<T>) =>
    managedDatabase.run(async database => {
      const scope = await readLocalScope(database);
      return work(await createRecordDocumentStore(database, scope), scope, database);
    });

  // Everything is read, checked and saved in one transaction, so a change in another tab can't slip in between.
  async function change(id: string, prepare: (record: FolderRecord, placement: Placement) => RecordEdit[]): Promise<void> {
    await run(async (store, scope, database) => {
      await database.transaction(async tx => {
        const stored = await store.readInTransaction(tx, 'folder', id);
        if (!stored) throw new Error('Folder is missing');
        for (const edit of prepare(stored.view.record, await readPlacement(tx, scope))) {
          const { bytes } = (await store.readInTransaction(tx, 'folder', id))!;
          await store.saveAllInTransaction(tx, [{ requestId: crypto.randomUUID(), type: 'folder', id, command: { kind: 'change', context: bytes, edit } }]);
        }
      });
    });
    saved();
  }

  return {
    async create(folder) {
      const record = await run(async (store, scope, database) => {
        const next = v.parse(folderRecordSchema, { schemaVersion: 1, appDataId: scope.appDataId, ...folder, name: folder.name.trim() });
        await database.transaction(async tx => {
          await checkPlaceTakesItems(tx, scope, placeOf(next));
          await store.saveAllInTransaction(tx, [{ requestId: `create:${next.id}`, type: 'folder', id: next.id, command: { kind: 'create', record: next } }]);
        });
        return next;
      });
      saved();
      return record;
    },

    list() {
      return run(async (store, scope, database) => {
        const placement = await readPlacement(database, scope);
        return (await store.list('folder')).filter(view => !view.deleted && !placement.isDeleted(listedPlace(view.record, placement))).map(view => view.record);
      });
    },

    placement() {
      return run((_, scope, database) => readPlacement(database, scope));
    },

    rename(id, name) {
      return change(id, (record, placement) => {
        checkPlaceLive(placement, { moduleId: record.moduleId, folderId: id });
        return [{ kind: 'patch', fields: { name: name.trim() } }];
      });
    },

    move(id, parentFolderId) {
      return change(id, (record, placement) => {
        const place = { moduleId: record.moduleId, folderId: parentFolderId };
        checkPlaceLive(placement, { moduleId: record.moduleId, folderId: id });
        checkPlaceLive(placement, place);
        if (placement.folderOf(place) !== parentFolderId) throw new Error('A folder stays in its module.');
        if (placement.wouldLoop(id, parentFolderId)) throw new Error('A folder can’t go inside itself.');
        return [{ kind: 'patch', fields: { parentFolderId } }];
      });
    },

    remove(id) {
      return change(id, () => [{ kind: 'delete' }]);
    },

    restore(id) {
      return change(id, (record, placement) => {
        if (placement.isModuleDeleted(record.moduleId)) throw new ModuleDeletedError();
        const above = placement.path({ moduleId: record.moduleId, folderId: id }).filter(folder => folder.id !== id);
        const own = placement.folder(id)?.deleted;
        return [...own ? [{ kind: 'restore' } as const] : [],
          ...above.some(folder => folder.deleted) ? [{ kind: 'patch', fields: { parentFolderId: null } } as const] : []];
      });
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const { openDatabase } = await import('../../../data/sqlite/openDatabase');
  return openDatabase(name);
}
