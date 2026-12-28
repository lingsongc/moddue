// Note storage: each note's title and place are a synced record, and its text is saved separately under its ID. Moving or
// restoring a note takes the images pasted into it along, so they are deleted, kept offline and counted with it.
import * as v from 'valibot';
import { notifyChange } from '../../../data/changeNotifications';
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { checkPlaceTakesItems } from '../../../sync/liveRecords';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import { readUpdate } from '../../../sync/notes/noteText';
import { readSavedText } from '../../../sync/notes/noteTextStore';
import { savedContents } from '../../../sync/notes/savedContents';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../../sync/recordDocumentStore';
import { createModuleItemRepository, type ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { NoteRecord } from '../domain/note';

/** editedAt is when the text last changed, here or in a version received, or when the note was created, in milliseconds. */
export type ListedNote = { note: NoteRecord; editedAt: number };
export type NotePlace = Pick<NoteRecord, 'moduleId' | 'folderId'>;
export type NewNote = NotePlace & { id: string; title: string };
export interface NoteRepository {
  create(note: NewNote): Promise<NoteRecord>;
  list(): Promise<ListedNote[]>;
  /** The plain text of every note that has some, by note ID, including notes whose record hasn't arrived or is deleted. */
  texts(): Promise<Map<string, string>>;
  /** Null when the note isn't on this device; deleted says whether it, its module or a folder above it is. */
  load(id: string): Promise<{ note: NoteRecord; deleted: boolean } | null>;
  rename(id: string, title: string): Promise<void>;
  move(id: string, place: NotePlace): Promise<void>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  subscribeSaves(listener: () => void): () => void;
}

const newNoteSchema = v.strictObject({ id: v.string(), title: v.string(), moduleId: v.nullable(v.string()), folderId: v.nullable(v.string()) });

export function createNoteRepository(databaseName = 'moddue', options: ModuleItemRepositoryOptions = {}): NoteRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const items = createModuleItemRepository('note', newNoteSchema, databaseName, { managedDatabase });
  const moveListeners = new Set<() => void>();
  const moved = () => {
    notifyChange(databaseName, 'notes');
    for (const listener of moveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };
  const transaction = (work: (tx: SqlExecutor, store: RecordDocumentStore, scope: RecordScope) => Promise<void>) => managedDatabase.run(async database => {
    const scope = await readLocalScope(database);
    const store = await createRecordDocumentStore(database, scope);
    await database.transaction(tx => work(tx, store, scope));
  });
  const load = async (id: string) => {
    const item = await items.load(id);
    if (!item) throw new Error('Note is missing');
    return item;
  };

  return {
    create: note => items.save(note),

    async list() {
      const { items: notes } = await items.list();
      return managedDatabase.run(async database => {
        const { appDataId, generation } = await readLocalScope(database);
        const edited = new Map((await database.query('SELECT note_id, edited_at FROM note_bodies WHERE app_data_id = ? AND generation = ?',
          [appDataId, generation])).map(row => [String(row.note_id), Number(row.edited_at)]));
        return notes.map(({ record, createdAt }) => ({ note: record, editedAt: edited.get(record.id) ?? createdAt * 1000 }));
      });
    },

    texts() {
      return managedDatabase.run(async database => new Map([...await savedContents(database, await readLocalScope(database))]
        .map(([id, { text }]) => [id, text])));
    },

    async load(id) {
      const item = await items.load(id);
      return item && { note: item.record, deleted: item.deleted };
    },

    async rename(id, title) {
      const item = await load(id);
      if (item.record.title === title) return;
      await items.change(item, { kind: 'patch', fields: { title } }, crypto.randomUUID());
    },

    async move(id, place) {
      await transaction(async (tx, store, scope) => {
        await checkPlaceTakesItems(tx, scope, place);
        await moveNoteIn(tx, store, scope, id, place);
      });
      moved();
    },

    async remove(id) {
      await items.change(await load(id), { kind: 'delete' }, crypto.randomUUID());
    },

    async restore(id) {
      const { moduleId, folderId } = await items.restore(id);
      await transaction((tx, store, scope) => moveImagesIn(tx, store, scope, id, { moduleId, folderId }));
      moved();
    },

    subscribeSaves(listener) {
      moveListeners.add(listener);
      const unsubscribe = items.subscribeSaves(listener);
      return () => {
        moveListeners.delete(listener);
        unsubscribe();
      };
    },
  };
}

/** Moves a live note and the images pasted into it, in the caller's transaction, which has checked the place. */
export async function moveNoteIn(tx: SqlExecutor, store: RecordDocumentStore, scope: RecordScope, id: string, place: NotePlace): Promise<void> {
  if (!await patchPlace(tx, store, 'note', id, place)) throw new Error('Note is missing');
  await moveImagesIn(tx, store, scope, id, place);
}

async function moveImagesIn(tx: SqlExecutor, store: RecordDocumentStore, scope: RecordScope, id: string, place: NotePlace): Promise<void> {
  const { imageIds } = readUpdate((await readSavedText(tx, scope, id)).update);
  for (const imageId of imageIds) {
    const image = await store.readInTransaction(tx, 'attachment', imageId);
    if (image?.view.record.embedded && !image.view.deleted) await patchPlace(tx, store, 'attachment', imageId, place);
  }
}

/** Changes where a note or file is; false when it isn't on this device. */
export async function patchPlace(tx: SqlExecutor, store: RecordDocumentStore, type: 'note' | 'attachment', id: string,
  { moduleId, folderId }: NotePlace): Promise<boolean> {
  const stored = await store.readInTransaction(tx, type, id);
  if (!stored) return false;
  const { record } = stored.view;
  if (record.moduleId === moduleId && record.folderId === folderId) return true;
  await store.saveAllInTransaction(tx, [{ requestId: crypto.randomUUID(), type, id,
    command: { kind: 'change', context: stored.bytes, edit: { kind: 'patch', fields: { moduleId, folderId } } } }]);
  return true;
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const { openDatabase } = await import('../../../data/sqlite/openDatabase');
  return openDatabase(name);
}
