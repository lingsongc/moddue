// File storage: each file's details are synced attachment and version records, and its contents are kept on this device
// in a content store. Adds, lists, renames, deletes and restores files, opens their contents and clears contents that no
// version names.
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database } from '../../../data/sqlite/sqlTypes';
import { notifyChange } from '../../../data/changeNotifications';
import { isModuleDeleted, ModuleDeletedError } from '../../../sync/liveRecords';
import { readLocalScope } from '../../../sync/localRecords';
import { createRecordDocumentStore } from '../../../sync/recordDocumentStore';
import type { RecordView } from '../../../sync/recordDocument';
import { createModuleItemRepository, type ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import { fileMimeType, newFileError, type AttachmentRecord, type AttachmentVersionRecord } from '../domain/attachment';
import { sha256Hex, type AttachmentContentStore } from './attachmentContentStore';
import * as v from 'valibot';

// Where a file's contents stand with Drive: nothing to show without a Google account or contents here, then waiting,
// failed (until Retry) or done.
export type FileTransfer = { kind: 'none' } | { kind: 'waiting' } | { kind: 'failed'; quota: boolean } | { kind: 'done' };
export type ListedFile = { attachment: AttachmentRecord; version: AttachmentVersionRecord | null; onDevice: boolean; createdAt: number;
  transfer: FileTransfer };
export type FileContents = { status: 'ok'; mimeType: string; source: { kind: 'blob'; blob: Blob } | { kind: 'path'; uri: string } }
  | { status: 'missing' } | { status: 'damaged' };
export type NewFile = { id: string; moduleId: string | null; filename: string; contents: Blob };
export interface AttachmentRepository {
  add(file: NewFile): Promise<ListedFile>;
  list(): Promise<{ files: ListedFile[]; modules: ModuleRecord[] }>;
  rename(id: string, filename: string, requestId: string): Promise<AttachmentRecord>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  contents(id: string): Promise<FileContents>;
  /** Clears a failed upload, so the next sync tries it again. */
  retryUpload(id: string): Promise<void>;
  /** Removes stored contents that no version names, returning how many were removed. */
  sweep(): Promise<number>;
  subscribe(listener: () => void): () => void;
  /** Hears this device's own changes to files (add, rename, delete, restore), so they can be synced. */
  subscribeSaves(listener: () => void): () => void;
}

const newAttachmentSchema = v.object({ id: v.string(), moduleId: v.nullable(v.string()), filename: v.string() });
// Contents written this recently may belong to an add still running in another tab, so cleanup leaves them.
const sweepGraceMs = 60 * 60 * 1000;

export function createAttachmentRepository(contentStore: AttachmentContentStore, databaseName = 'moddue',
  options: ModuleItemRepositoryOptions = {}): AttachmentRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const items = createModuleItemRepository('attachment', newAttachmentSchema, databaseName, { managedDatabase });
  const notify = () => notifyChange(databaseName, 'attachments');
  // Hear adds and upload retries; the record changes reach save listeners through the item repository.
  const addListeners = new Set<() => void>();

  async function versionOf(database: Database, attachmentId: string): Promise<AttachmentVersionRecord | null> {
    const store = await createRecordDocumentStore(database, await readLocalScope(database));
    return newest(await store.list('attachmentVersion', attachmentId));
  }

  return {
    async add({ id, moduleId, filename, contents }) {
      const mimeType = fileMimeType(filename, contents.type);
      const refused = newFileError({ type: mimeType, size: contents.size });
      if (refused) throw new Error(refused);
      const name = filename.trim();
      if (!name) throw new Error('Enter a file name.');
      const contentRef = crypto.randomUUID();
      const hash = await sha256Hex(contents);
      await contentStore.write(contentRef, contents);
      try {
        return await managedDatabase.run(async database => {
          const scope = await readLocalScope(database);
          const store = await createRecordDocumentStore(database, scope);
          const attachment: AttachmentRecord = { schemaVersion: 1, id, appDataId: scope.appDataId, moduleId, filename: name };
          const version: AttachmentVersionRecord = { schemaVersion: 1, id: crypto.randomUUID(), appDataId: scope.appDataId, attachmentId: id,
            mimeType, byteSize: contents.size, contentHash: { algorithm: 'sha256', value: hash }, contentRef,
            createdAt: new Date().toISOString() };
          await database.transaction(async tx => {
            if (await isModuleDeleted(tx, scope, moduleId)) throw new ModuleDeletedError();
            await store.saveAllInTransaction(tx, [
              { requestId: `create:${id}`, type: 'attachment', id, command: { kind: 'create', record: attachment } },
              { requestId: `create:${version.id}`, type: 'attachmentVersion', id: version.id, command: { kind: 'create', record: version } },
            ]);
            await tx.execute('INSERT OR REPLACE INTO attachment_contents (content_ref, byte_size, sha256) VALUES (?, ?, ?)', [contentRef, contents.size, hash]);
          });
          notify();
          for (const listener of addListeners) listener();
          const connected = (await database.query('SELECT 1 FROM connected_google_account')).length > 0;
          return { attachment, version, onDevice: true, createdAt: await store.creationTime('attachment', id),
            transfer: connected ? { kind: 'waiting' } : { kind: 'none' } } satisfies ListedFile;
        });
      } catch (error) {
        // A save whose reply was lost may still have committed; its contents must stay with it.
        if (!await saved(contentRef).catch(() => true)) await contentStore.remove(contentRef);
        throw error;
      }
    },

    async list() {
      const { items: listed, modules } = await items.list();
      return managedDatabase.run(async database => {
        const onDevice = new Set((await database.query('SELECT content_ref FROM attachment_contents')).map(row => String(row.content_ref)));
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        const connected = (await database.query('SELECT 1 FROM connected_google_account')).length > 0;
        const uploads = new Map((await database.query('SELECT content_ref, state, failure FROM attachment_uploads WHERE app_data_id = ? AND generation = ?',
          [scope.appDataId, scope.generation])).map(row => [String(row.content_ref), row]));
        const versions = new Map<string, RecordView<'attachmentVersion'>[]>();
        for (const view of await store.list('attachmentVersion')) versions.set(view.record.attachmentId, [...versions.get(view.record.attachmentId) ?? [], view]);
        const files = listed.map(item => {
          const version = newest(versions.get(item.record.id) ?? []);
          const here = version !== null && onDevice.has(version.contentRef);
          const upload = version ? uploads.get(version.contentRef) : undefined;
          const transfer: FileTransfer = !connected || !here ? { kind: 'none' }
            : upload?.state === 'done' ? { kind: 'done' }
            : upload?.state === 'failed' ? { kind: 'failed', quota: upload.failure === 'quota' }
            : { kind: 'waiting' };
          return { attachment: item.record, version, onDevice: here, createdAt: item.createdAt, transfer };
        });
        return { files, modules };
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
      await items.restore(id);
      notify();
    },

    async retryUpload(id) {
      await managedDatabase.run(async database => {
        const version = await versionOf(database, id);
        if (!version) return;
        const scope = await readLocalScope(database);
        // A kept Drive session lets the upload continue where it stopped.
        await database.execute(`UPDATE attachment_uploads SET state = 'uploading', failure = NULL
          WHERE app_data_id = ? AND generation = ? AND content_ref = ? AND state = 'failed'`,
          [scope.appDataId, scope.generation, version.contentRef]);
      });
      notify();
      for (const listener of addListeners) listener();
    },

    contents(id) {
      return managedDatabase.run(async database => {
        const version = await versionOf(database, id);
        if (!version) return { status: 'missing' };
        const [row] = await database.query('SELECT byte_size FROM attachment_contents WHERE content_ref=?', [version.contentRef]);
        const size = row ? await contentStore.size(version.contentRef) : null;
        if (size === null) return { status: 'missing' };
        if (size !== version.byteSize) return { status: 'damaged' };
        const uri = await contentStore.uri(version.contentRef);
        if (uri) return { status: 'ok', mimeType: version.mimeType, source: { kind: 'path', uri } };
        const blob = await contentStore.read(version.contentRef);
        if (!blob) return { status: 'missing' };
        return { status: 'ok', mimeType: version.mimeType, source: { kind: 'blob', blob: new Blob([blob], { type: version.mimeType }) } };
      });
    },

    async sweep() {
      const named = await managedDatabase.run(async database => new Set((await database.query(
        "SELECT record_json FROM sync_record_views WHERE entity_type='attachmentVersion'"))
        .map(row => (JSON.parse(String(row.record_json)) as AttachmentVersionRecord).contentRef)));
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
      addListeners.add(listener);
      const unsubscribe = items.subscribeSaves(listener);
      return () => {
        addListeners.delete(listener);
        unsubscribe();
      };
    },
  };

  function saved(contentRef: string): Promise<boolean> {
    return managedDatabase.run(async database =>
      (await database.query('SELECT 1 FROM attachment_contents WHERE content_ref=?', [contentRef])).length > 0);
  }
}

function newest(views: RecordView<'attachmentVersion'>[]): AttachmentVersionRecord | null {
  const live = views.filter(view => !view.deleted).map(view => view.record);
  return live.reduce<AttachmentVersionRecord | null>((latest, version) => !latest || version.createdAt > latest.createdAt ? version : latest, null);
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const module = await import('../../../data/sqlite/openDatabase');
  return module.openDatabase(name);
}
