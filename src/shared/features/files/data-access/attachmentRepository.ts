// File storage: each file's details are a synced attachment record, and its contents are kept on this device
// in a content store. Adds, lists, renames, deletes and restores files, opens their contents, keeps files and folders
// available offline on this device and clears contents that no file names.
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { notifyChange } from '../../../data/changeNotifications';
import { checkPlaceTakesItems, isItemLive, RecordDeletedError } from '../../../sync/liveRecords';
import { readPlacement, type Place } from '../../../sync/placement';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import { createRecordDocumentStore, type RecordDocumentStore } from '../../../sync/recordDocumentStore';
import { createModuleItemRepository, type ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { fileMimeType, newFileError, type AttachmentRecord } from '../domain/attachment';
import { sha256Hex, type AttachmentContentStore } from './attachmentContentStore';
import type { AnnotationRecord } from '../../pdf/domain/annotation';
import { movePicturesIn, pictureImages } from '../../pdf/data-access/pictureImages';
import { filesInNotes } from '../../../sync/notes/noteFiles';
import { liveLinkCounts } from './linkRepository';
import * as v from 'valibot';

// Where a file's contents stand with Drive: nothing to show without a Google account or contents here, then waiting,
// failed (until Retry) or done.
export type FileTransfer = { kind: 'none' } | { kind: 'waiting' } | { kind: 'failed'; quota: boolean } | { kind: 'done' };
/** availableOffline says whether the file is kept on this device by its own mark or that of a folder or module above it; links counts the live tasks
 *  and events linked to it; annotated says whether a PDF has annotations made in Moddue. */
export type ListedFile = { attachment: AttachmentRecord; onDevice: boolean; createdAt: number;
  transfer: FileTransfer; availableOffline: 'file' | 'folder' | null; links: number; annotated: boolean };
/** A 'folder' is a module, or General (null); a 'note-folder' is a folder inside one. Each covers everything beneath it. */
export type OfflineTarget = { kind: 'file'; id: string } | { kind: 'folder'; moduleId: string | null } | { kind: 'note-folder'; id: string };
export type FileContents = { status: 'ok'; mimeType: string; source: { kind: 'blob'; blob: Blob } | { kind: 'path'; uri: string } }
  | { status: 'missing' } | { status: 'damaged' };
/** embedded marks an image pasted into a note or PDF, which no file list shows; annotations are a PDF's own, stored together with it,
 *  and pictures the images they name. */
export type NewFile = { id: string; moduleId: string | null; folderId?: string | null; embedded?: boolean; filename: string; contents: Blob;
  annotations?: readonly AnnotationRecord[]; pictures?: readonly { id: string; contents: Blob }[] };
export interface AttachmentRepository {
  add(file: NewFile): Promise<ListedFile>;
  /** Adds a picture to a PDF: its image, stored where the PDF is under the ID the picture names, and the annotation, together. Adding it
   *  again, because the first answer was lost, changes nothing. */
  addPicture(picture: AnnotationRecord, contents: Blob): Promise<void>;
  /** Every live file except pasted images. offlineFolders lists the modules kept available offline on this device, with null
   *  for General, and offlineNoteFolders the folders inside them; connected says whether a Google account is connected. */
  list(): Promise<{ files: ListedFile[]; modules: ModuleRecord[]; offlineFolders: (string | null)[]; offlineNoteFolders: string[]; connected: boolean }>;
  /** The live files with these IDs wherever they are, even in a deleted module or folder, for the tasks, events and notes they are linked to. */
  listByIds(ids: readonly string[]): Promise<{ files: ListedFile[]; connected: boolean }>;
  rename(id: string, filename: string, requestId: string): Promise<AttachmentRecord>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** Files opened longest ago are cleared first; countsAsOpened is false for a read that isn't the person opening the file. */
  contents(id: string, options?: { countsAsOpened?: boolean }): Promise<FileContents>;
  /** Clears a failed upload, so the next sync tries it again. */
  retryUpload(id: string): Promise<void>;
  /** Keeps a file or folder available offline on this device, or stops; syncing is unchanged. */
  setAvailableOffline(target: OfflineTarget, on: boolean): Promise<void>;
  /** Removes stored contents that no file names, returning how many were removed, and offline marks from earlier generations. */
  sweep(): Promise<number>;
  subscribe(listener: () => void): () => void;
  /** Hears this device's own changes to files (add, rename, delete, restore), so they can be synced. */
  subscribeSaves(listener: () => void): () => void;
}

const newAttachmentSchema = v.object({ id: v.string(), moduleId: v.nullable(v.string()), filename: v.string() });
const pictureName = ({ type }: Blob) => `Picture.${type === 'image/jpeg' ? 'jpg' : 'png'}`;
// Contents written this recently may belong to an add still running in another tab, so cleanup leaves them.
const sweepGraceMs = 60 * 60 * 1000;

export function createAttachmentRepository(contentStore: AttachmentContentStore, databaseName = 'moddue',
  options: ModuleItemRepositoryOptions = {}): AttachmentRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const items = createModuleItemRepository('attachment', newAttachmentSchema, databaseName, { managedDatabase });
  const notify = () => notifyChange(databaseName, 'attachments');
  // Hear adds, upload retries and offline marks; the record changes reach save listeners through the item repository.
  const saveListeners = new Set<() => void>();
  const notifySaved = () => {
    notify();
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };

  async function attachmentOf(database: Database, id: string): Promise<AttachmentRecord | null> {
    const store = await createRecordDocumentStore(database, await readLocalScope(database));
    return (await store.read('attachment', id))?.view.record ?? null;
  }

  // How each file's contents stand on this device and with Drive, whether it is available offline and how many links it has.
  async function describeFiles(database: Database, records: readonly { record: AttachmentRecord; createdAt: number }[]) {
    const onDevice = new Set((await database.query('SELECT content_ref FROM attachment_contents')).map(row => String(row.content_ref)));
    const scope = await readLocalScope(database);
    const store = await createRecordDocumentStore(database, scope);
    const connected = (await database.query('SELECT 1 FROM connected_google_account')).length > 0;
    const uploads = new Map((await database.query('SELECT content_ref, state, failure FROM attachment_uploads WHERE app_data_id = ? AND generation = ?',
      [scope.appDataId, scope.generation])).map(row => [String(row.content_ref), row]));
    const marks = await offlineMarks(database, scope);
    const links = await liveLinkCounts(store, await readPlacement(database, scope), await filesInNotes(database, scope));
    const annotated = new Set((await database.query(
      "SELECT DISTINCT parent_id FROM sync_record_views WHERE app_data_id = ? AND generation = ? AND entity_type = 'annotation' AND deleted = 0",
      [scope.appDataId, scope.generation])).map(row => String(row.parent_id)));
    const files = records.map(item => {
      const here = onDevice.has(item.record.contentRef);
      const upload = uploads.get(item.record.contentRef);
      const transfer: FileTransfer = !connected || !here ? { kind: 'none' }
        : upload?.state === 'done' ? { kind: 'done' }
        : upload?.state === 'failed' ? { kind: 'failed', quota: upload.failure === 'quota' }
        : { kind: 'waiting' };
      return { attachment: item.record, onDevice: here, createdAt: item.createdAt, transfer, availableOffline: marks.of(item.record),
        links: links.get(item.record.id) ?? 0, annotated: annotated.has(item.record.id) } satisfies ListedFile;
    });
    return { files, offlineFolders: marks.modules, offlineNoteFolders: marks.folders, connected };
  }

  // Stores a file's contents and those of its pictures, then their records and the annotations. placeIn says where it goes, in the transaction, and refuses a place that is gone.
  async function addFile({ id, embedded = false, filename, contents, annotations = [], pictures = [] }: Omit<NewFile, 'moduleId' | 'folderId'>,
    placeIn: (tx: SqlExecutor, scope: RecordScope, store: RecordDocumentStore) => Promise<{ moduleId: string | null; folderId: string | null }>): Promise<ListedFile> {
    const stored: (Pick<AttachmentRecord, 'id' | 'embedded' | 'mimeType' | 'contentRef'> & { name: string; contents: Blob; hash: string })[] = [];
    for (const file of [{ id, embedded, filename, contents }, ...pictures.map(picture => ({ ...picture, embedded: true, filename: pictureName(picture.contents) }))]) {
      const mimeType = fileMimeType(file.filename, file.contents.type);
      const refused = newFileError({ type: mimeType, size: file.contents.size });
      if (refused) throw new Error(refused);
      const name = file.filename.trim();
      if (!name) throw new Error('Enter a file name.');
      stored.push({ id: file.id, embedded: file.embedded, contents: file.contents, name, mimeType, contentRef: crypto.randomUUID(), hash: await sha256Hex(file.contents) });
    }
    try {
      for (const file of stored) await contentStore.write(file.contentRef, file.contents);
      return await managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const attachment = await database.transaction(async tx => {
          const place = await placeIn(tx, scope, store), createdAt = new Date().toISOString();
          const records = stored.map((file): AttachmentRecord => ({ schemaVersion: 1, id: file.id, appDataId: scope.appDataId, ...place, filename: file.name,
            mimeType: file.mimeType, byteSize: file.contents.size, sha256: file.hash, contentRef: file.contentRef, createdAt, embedded: file.embedded }));
          await store.saveAllInTransaction(tx, [
            ...records.map(record => ({ requestId: `create:${record.id}`, type: 'attachment' as const, id: record.id, command: { kind: 'create' as const, record } })),
            ...annotations.map(record => ({ requestId: `create:${record.id}`, type: 'annotation' as const, id: record.id,
              command: { kind: 'create' as const, record: { ...record, appDataId: scope.appDataId } } })),
          ]);
          for (const { contentRef, byteSize, sha256 } of records) {
            await tx.execute('INSERT OR REPLACE INTO attachment_contents (content_ref, byte_size, sha256, last_opened_at) VALUES (?, ?, ?, ?)',
              [contentRef, byteSize, sha256, Date.now()]);
          }
          return records[0];
        });
        notifySaved();
        const connected = (await database.query('SELECT 1 FROM connected_google_account')).length > 0;
        const marks = await offlineMarks(database, scope);
        return { attachment, onDevice: true, createdAt: await store.creationTime('attachment', id),
          transfer: connected ? { kind: 'waiting' } : { kind: 'none' }, availableOffline: marks.of(attachment), links: 0, annotated: annotations.length > 0 } satisfies ListedFile;
      });
    } catch (error) {
      // A save whose reply was lost may still have committed; its contents must stay with it.
      if (!await saved(stored[0].contentRef).catch(() => true)) for (const { contentRef } of stored) await contentStore.remove(contentRef).catch(() => {});
      throw error;
    }
  }

  return {
    add: ({ moduleId, folderId = null, ...file }) => addFile(file, async (tx, scope) => {
      // A slow add can outlast this device's data being replaced, so its place must be in it.
      await checkPlaceTakesItems(tx, scope, { moduleId, folderId });
      return { moduleId, folderId };
    }),

    async addPicture(picture, contents) {
      if (picture.imageId === null) throw new Error('A picture needs an image');
      const isSaved = await managedDatabase.run(async database =>
        await (await createRecordDocumentStore(database, await readLocalScope(database))).read('annotation', picture.id) !== null);
      if (isSaved) return;
      await addFile({ id: picture.imageId, embedded: true, filename: pictureName(contents), contents, annotations: [picture] }, async (tx, scope, store) => {
        if (!await isItemLive(tx, scope, 'attachment', picture.attachmentId)) throw new RecordDeletedError();
        const { moduleId, folderId } = (await store.readInTransaction(tx, 'attachment', picture.attachmentId))!.view.record;
        return { moduleId, folderId };
      });
    },

    async list() {
      const { items: listed, modules } = await items.list();
      return managedDatabase.run(async database => {
        const { files, ...rest } = await describeFiles(database, listed.filter(item => !item.record.embedded));
        return { files, modules, ...rest };
      });
    },

    listByIds(ids) {
      return managedDatabase.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        const wanted = new Set(ids);
        const live: { record: AttachmentRecord; createdAt: number }[] = [];
        for (const view of await store.list('attachment')) {
          if (!view.deleted && wanted.has(view.record.id)) live.push({ record: view.record, createdAt: view.createdAt });
        }
        const { files, connected } = await describeFiles(database, live);
        return { files, connected };
      });
    },

    async rename(id, filename, requestId) {
      const item = await items.load(id);
      if (!item) throw new Error('File is missing');
      const name = filename.trim();
      if (!name) throw new Error('Enter a file name.');
      const record = await items.change(item, { kind: 'patch', fields: { filename: name } }, requestId);
      notify();
      return record;
    },

    async remove(id) {
      const item = await items.load(id);
      if (!item) throw new Error('File is missing');
      await items.change(item, { kind: 'delete' }, crypto.randomUUID());
      notify();
    },

    async restore(id) {
      const { moduleId, folderId } = await items.restore(id);
      await managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        await database.transaction(tx => movePicturesIn(tx, store, scope, id, { moduleId, folderId }));
      });
      notify();
    },

    async retryUpload(id) {
      await managedDatabase.run(async database => {
        const attachment = await attachmentOf(database, id);
        if (!attachment) return;
        const scope = await readLocalScope(database);
        // A kept Drive session lets the upload continue where it stopped.
        await database.execute(`UPDATE attachment_uploads SET state = 'uploading', failure = NULL
          WHERE app_data_id = ? AND generation = ? AND content_ref = ? AND state = 'failed'`,
          [scope.appDataId, scope.generation, attachment.contentRef]);
      });
      notifySaved();
    },

    async setAvailableOffline(target, on) {
      await managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const kind = target.kind;
        const targetId = target.kind === 'folder' ? target.moduleId ?? '' : target.id;
        await database.execute(on
          ? 'INSERT OR IGNORE INTO available_offline VALUES (?, ?, ?, ?)'
          : 'DELETE FROM available_offline WHERE app_data_id = ? AND generation = ? AND kind = ? AND target_id = ?',
        [scope.appDataId, scope.generation, kind, targetId]);
      });
      notifySaved();
    },

    contents(id, { countsAsOpened = true } = {}) {
      return managedDatabase.run(async database => {
        const attachment = await attachmentOf(database, id);
        if (!attachment) return { status: 'missing' };
        const [row] = await database.query('SELECT byte_size FROM attachment_contents WHERE content_ref=?', [attachment.contentRef]);
        const size = row ? await contentStore.size(attachment.contentRef) : null;
        if (size === null) return { status: 'missing' };
        if (size !== attachment.byteSize) return { status: 'damaged' };
        if (countsAsOpened) await database.execute('UPDATE attachment_contents SET last_opened_at = ? WHERE content_ref = ?', [Date.now(), attachment.contentRef]);
        const uri = await contentStore.uri(attachment.contentRef);
        if (uri) return { status: 'ok', mimeType: attachment.mimeType, source: { kind: 'path', uri } };
        const blob = await contentStore.read(attachment.contentRef);
        if (!blob) return { status: 'missing' };
        return { status: 'ok', mimeType: attachment.mimeType, source: { kind: 'blob', blob: new Blob([blob], { type: attachment.mimeType }) } };
      });
    },

    async sweep() {
      // Earlier generations of this dataset are never returned to, so their offline marks go.
      await managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        await database.execute('DELETE FROM available_offline WHERE app_data_id = ? AND generation < ?', [scope.appDataId, scope.generation]);
      });
      const named = await managedDatabase.run(async database => new Set((await database.query(
        "SELECT record_json FROM sync_record_views WHERE entity_type='attachment'"))
        .map(row => (JSON.parse(String(row.record_json)) as AttachmentRecord).contentRef)));
      const cutoff = Date.now() - sweepGraceMs;
      let removed = 0;
      for (const { contentRef, writtenAt } of await contentStore.list()) {
        if (named.has(contentRef) || writtenAt > cutoff) continue;
        await contentStore.remove(contentRef);
        await managedDatabase.run(database => database.execute('DELETE FROM attachment_contents WHERE content_ref=?', [contentRef]));
        removed++;
      }
      return removed;
    },

    subscribe: items.subscribe,
    subscribeSaves(listener) {
      saveListeners.add(listener);
      const unsubscribe = items.subscribeSaves(listener);
      return () => {
        saveListeners.delete(listener);
        unsubscribe();
      };
    },
  };

  function saved(contentRef: string): Promise<boolean> {
    return managedDatabase.run(async database =>
      (await database.query('SELECT 1 FROM attachment_contents WHERE content_ref=?', [contentRef])).length > 0);
  }
}

/** This device's available-offline marks in a dataset. A mark on a module or folder covers everything beneath it and comes
 *  before a file's own. */
export async function offlineMarks(executor: SqlExecutor, scope: RecordScope) {
  const rows = await executor.query('SELECT kind, target_id FROM available_offline WHERE app_data_id = ? AND generation = ?',
    [scope.appDataId, scope.generation]);
  const marked = (kind: OfflineTarget['kind']) => rows.filter(row => row.kind === kind).map(row => String(row.target_id));
  const files = new Set(marked('file'));
  // A PDF's pictures are kept with it.
  for (const id of [...files]) for (const imageId of await pictureImages(executor, scope, id)) files.add(imageId);
  const modules = marked('folder').map(id => id || null);
  const folders = marked('note-folder');
  const placement = await readPlacement(executor, scope);
  const covers = (place: Place) => modules.includes(place.moduleId) || placement.path(place).some(folder => folders.includes(folder.id));
  return {
    any: rows.length > 0,
    modules,
    folders,
    of: (attachment: AttachmentRecord): 'file' | 'folder' | null => covers(attachment) ? 'folder' : files.has(attachment.id) ? 'file' : null,
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}
