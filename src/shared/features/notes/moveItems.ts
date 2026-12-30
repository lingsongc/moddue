// Moves, deletes and copies several folders, notes and files as one change: every item or none, with an undo for all of them.
import { notifyChange } from '../../data/changeNotifications';
import type { ManagedDatabase } from '../../data/sqlite/managedDatabase';
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import { checkPlaceTakesItems, listedPlace, ModuleDeletedError, placeOf, RecordDeletedError } from '../../sync/liveRecords';
import { readLocalScope, type RecordScope } from '../../sync/localRecords';
import { FolderDeletedError, readPlacement, type Place, type Placement } from '../../sync/placement';
import type { RecordEdit } from '../../sync/recordDocument';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../sync/recordDocumentStore';
import { copyItemsIn } from './copyItems';
import { movePicturesIn } from '../pdf/data-access/pictureImages';
import { moveNoteIn, patchPlace } from './data-access/noteRepository';
import type { ItemRef } from './folderContents';

export interface ItemMover {
  /** Moves every item or none, in one transaction. undo puts each back where it was. */
  move(items: readonly ItemRef[], to: Place): Promise<UndoableChange>;
  remove(items: readonly ItemRef[]): Promise<UndoableChange>;
  /** Copies every item or none, with everything inside the folders. undo moves the copies to the bin. */
  copy(items: readonly ItemRef[], to: Place): Promise<UndoableChange>;
  subscribeSaves(listener: () => void): () => void;
}
export type UndoableChange = { undo(): Promise<void> };

/** The items can't go there; the message says why. */
export class PlaceRefusedError extends Error {}

/** Null when every item may go there; otherwise what to say. */
export function moveProblem(items: readonly ItemRef[], to: Place, placement: Placement): string | null {
  const folders = items.filter(item => item.type === 'folder').map(item => placement.folder(item.id));
  if (folders.some(folder => folder && folder.moduleId !== to.moduleId)) return 'A folder can’t move to another module.';
  return copyProblem(items, to, placement);
}

export function copyProblem(items: readonly ItemRef[], to: Place, placement: Placement): string | null {
  return items.some(item => item.type === 'folder' && placement.folder(item.id)?.moduleId === to.moduleId
    && placement.wouldLoop(item.id, to.folderId ?? null)) ? 'A folder can’t go inside itself.' : null;
}

type Change = { tx: SqlExecutor; store: RecordDocumentStore; scope: RecordScope };

export function createItemMover(managedDatabase: ManagedDatabase, databaseName: string): ItemMover {
  const listeners = new Set<() => void>();
  const change = async <T>(work: (change: Change) => Promise<T>): Promise<T> => {
    const result = await managedDatabase.run(async database => {
      const scope = await readLocalScope(database);
      const store = await createRecordDocumentStore(database, scope);
      return database.transaction(tx => work({ tx, store, scope }));
    });
    notifyChange(databaseName, 'notes');
    for (const listener of listeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
    return result;
  };

  const remove = (items: readonly ItemRef[]) => change(async context => {
    const removed: ItemRef[] = [];
    for (const item of await outermost(context, items, await readPlacement(context.tx, context.scope))) {
      const stored = await context.store.readInTransaction(context.tx, item.type, item.id);
      if (!stored) throw new Error('An item is missing');
      if (stored.view.deleted) continue;
      await edit(context, item, { kind: 'delete' });
      removed.push(item);
    }
    return removed;
  });

  return {
    async move(items, to) {
      const before = await change(async context => {
        await checkPlaceTakesItems(context.tx, context.scope, to);
        const placement = await readPlacement(context.tx, context.scope);
        const problem = moveProblem(items, to, placement);
        if (problem) throw new PlaceRefusedError(problem);
        const places: { item: ItemRef; place: Place }[] = [];
        for (const item of await outermost(context, items, placement)) {
          places.push({ item, place: await livePlace(context, item, placement) });
          await place(context, item, to);
        }
        return places;
      });
      return { undo: () => change(async context => {
        const placement = await readPlacement(context.tx, context.scope);
        for (const { item, place: earlier } of before) {
          if (placement.isModuleDeleted(earlier.moduleId)) throw new ModuleDeletedError();
          if (placement.isDeleted(earlier)) throw new FolderDeletedError();
          await livePlace(context, item, placement);
          await place(context, item, earlier);
        }
      }) };
    },

    async remove(items) {
      const removed = await remove(items);
      return { undo: () => change(async context => {
        for (const item of removed) await restore(context, item);
      }) };
    },

    async copy(items, to) {
      const copies = await change(async context => {
        const { tx, store, scope } = context;
        await checkPlaceTakesItems(tx, scope, to);
        const placement = await readPlacement(tx, scope);
        const problem = copyProblem(items, to, placement);
        if (problem) throw new PlaceRefusedError(problem);
        return copyItemsIn(tx, store, scope, await outermost(context, items, placement), to, placement);
      });
      return { undo: async () => { await remove(copies); } };
    },

    subscribeSaves(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

async function edit({ tx, store }: Change, { type, id }: ItemRef, change: RecordEdit): Promise<void> {
  const { bytes } = (await store.readInTransaction(tx, type, id))!;
  await store.saveAllInTransaction(tx, [{ requestId: crypto.randomUUID(), type, id, command: { kind: 'change', context: bytes, edit: change } }]);
}

// The items not already inside a chosen folder. Search results can list both, and what is in a folder goes with it.
async function outermost({ tx, store }: Change, items: readonly ItemRef[], placement: Placement): Promise<ItemRef[]> {
  const chosen = new Set(items.filter(item => item.type === 'folder').map(item => item.id));
  const outer: ItemRef[] = [];
  for (const item of items) {
    const record = (await store.readInTransaction(tx, item.type, item.id))?.view.record;
    if (!record || !placement.path(listedPlace(record, placement)).some(folder => chosen.has(folder.id))) outer.push(item);
  }
  return outer;
}

// Where a live item is. One deleted meanwhile, in another tab or on another device, stops the whole change.
async function livePlace({ tx, store }: Change, { type, id }: ItemRef, placement: Placement): Promise<Place> {
  const stored = await store.readInTransaction(tx, type, id);
  if (!stored) throw new Error('An item is missing');
  const { record, deleted } = stored.view;
  if (deleted || placement.isDeleted(listedPlace(record, placement))) throw new RecordDeletedError();
  return placeOf(record);
}

async function place(context: Change, item: ItemRef, { moduleId, folderId = null }: Place): Promise<void> {
  const { tx, store, scope } = context;
  if (item.type === 'note') await moveNoteIn(tx, store, scope, item.id, { moduleId, folderId });
  else if (item.type === 'attachment') {
    await patchPlace(tx, store, 'attachment', item.id, { moduleId, folderId });
    await movePicturesIn(tx, store, scope, item.id, { moduleId, folderId });
  }
  else if ((await store.readInTransaction(tx, 'folder', item.id))!.view.record.parentFolderId !== folderId) {
    await edit(context, item, { kind: 'patch', fields: { parentFolderId: folderId } });
  }
}

// Brings an item back, out of whatever above it is still deleted.
async function restore(context: Change, item: ItemRef): Promise<void> {
  const { tx, store, scope } = context;
  const stored = await store.readInTransaction(tx, item.type, item.id);
  if (!stored) throw new Error('An item is missing');
  const placement = await readPlacement(tx, scope);
  const found = listedPlace(stored.view.record, placement);
  const moduleDeleted = placement.isModuleDeleted(found.moduleId);
  if (item.type === 'folder' && moduleDeleted) throw new ModuleDeletedError();
  if (stored.view.deleted) await edit(context, item, { kind: 'restore' });
  if (placement.isDeleted(found)) await place(context, item, { moduleId: moduleDeleted ? null : found.moduleId, folderId: null });
}
