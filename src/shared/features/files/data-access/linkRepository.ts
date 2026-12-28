// Links between files and the tasks, events and notes they belong to, kept as synced content link records that copy and own
// nothing. A file placed in a note's text is linked by the text itself, without a record. Each device creates its own records, so one pair can have several; a pair is linked while any live record joins
// it, and unlinking deletes them all.
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { notifyChange } from '../../../data/changeNotifications';
import { placeOf, RecordDeletedError } from '../../../sync/liveRecords';
import { readPlacement, type Place, type Placement } from '../../../sync/placement';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import { filesInNotes } from '../../../sync/notes/noteFiles';
import { createRecordDocumentStore, type RecordDocumentStore, type RecordSaveRequest } from '../../../sync/recordDocumentStore';
import type { RecordView } from '../../../sync/recordDocument';
import type { ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { ContentLinkRecord, LinkSource } from '../domain/contentLink';

export interface LinkRepository {
  /** Links the file to the source unless a live link joins them; refuses a missing or deleted file or source. */
  link(source: LinkSource, attachmentId: string): Promise<void>;
  /** Deletes every live link record joining them. */
  unlink(source: LinkSource, attachmentId: string): Promise<void>;
  /** The files link records join to the source, once each, whatever state the source is in. Leaves out files only in a note's text. */
  filesOf(source: LinkSource): Promise<string[]>;
  /** The live tasks, events and notes (not deleted, nor in a deleted module or folder) linked to the file, once each. */
  sourcesOf(attachmentId: string): Promise<LinkSource[]>;
  /** The notes with the file in their text, where only editing the text removes the link. */
  notesHolding(attachmentId: string): Promise<string[]>;
  subscribeSaves(listener: () => void): () => void;
}

export function createLinkRepository(databaseName = 'moddue', options: ModuleItemRepositoryOptions = {}): LinkRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();
  const saved = () => {
    notifyChange(databaseName, 'attachments');
    for (const listener of saveListeners) {
      try { listener(); } catch { /* A listener cannot undo a committed save. */ }
    }
  };
  const read = <T>(work: (store: RecordDocumentStore, scope: RecordScope, database: Database) => Promise<T>) =>
    managedDatabase.run(async database => {
      const scope = await readLocalScope(database);
      return work(await createRecordDocumentStore(database, scope), scope, database);
    });

  return {
    async link(source, attachmentId) {
      const changed = await read(async (store, scope, database) => {
        if (joining(await store.list('contentLink'), source, attachmentId).some(view => !view.deleted)) return false;
        // Always a new record: restoring a deleted one would lose to a removal made meanwhile on another device.
        const id = crypto.randomUUID();
        const request: RecordSaveRequest = { requestId: `link:${id}`, type: 'contentLink', id, command: { kind: 'create', record: {
          schemaVersion: 1, id, appDataId: scope.appDataId, source: { ...source }, target: { type: 'attachment', id: attachmentId } } } };
        await database.transaction(async tx => {
          // Checked in the transaction, so a deletion in another tab can't slip in between.
          if (!await isLive(tx, scope, 'attachment', attachmentId) || !await isLive(tx, scope, source.type, source.id)) throw new RecordDeletedError();
          await store.saveAllInTransaction(tx, [request]);
        });
        return true;
      });
      if (changed) saved();
    },

    async unlink(source, attachmentId) {
      const changed = await read(async store => {
        const live = joining(await store.list('contentLink'), source, attachmentId).filter(view => !view.deleted);
        const requests: RecordSaveRequest[] = [];
        for (const view of live) {
          const stored = await store.read('contentLink', view.record.id);
          if (stored) requests.push({ requestId: `unlink:${view.record.id}:${crypto.randomUUID()}`, type: 'contentLink', id: view.record.id,
            command: { kind: 'change', context: stored.bytes, edit: { kind: 'delete' } } });
        }
        if (requests.length) await store.saveAll(requests);
        return requests.length > 0;
      });
      if (changed) saved();
    },

    filesOf(source) {
      return read(async store => unique((await store.list('contentLink'))
        .filter(view => !view.deleted && sameEnd(view.record.source, source) && view.record.target.type === 'attachment')
        .map(view => view.record.target.id)));
    },

    sourcesOf(attachmentId) {
      return read(async (store, scope, database) => {
        const live = await liveSources(store, await readPlacement(database, scope));
        const linked = (await store.list('contentLink'))
          .filter(view => !view.deleted && view.record.target.type === 'attachment' && view.record.target.id === attachmentId)
          .map(view => `${view.record.source.type}:${view.record.source.id}`);
        const holding = holders(await filesInNotes(database, scope), attachmentId).map(noteId => `note:${noteId}`);
        const keys = unique([...linked, ...holding]).filter(key => live.has(key));
        return keys.map(key => {
          const [type, ...id] = key.split(':');
          return { type: type as LinkSource['type'], id: id.join(':') };
        });
      });
    },

    notesHolding(attachmentId) {
      return read(async (_, scope, database) => holders(await filesInNotes(database, scope), attachmentId));
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },
  };
}

/** For each file, how many live tasks, events and notes link to it. noteFiles are those in each note's text. */
export async function liveLinkCounts(store: RecordDocumentStore, placement: Placement, noteFiles: ReadonlyMap<string, readonly string[]>): Promise<Map<string, number>> {
  const live = await liveSources(store, placement);
  const sources = new Map<string, Set<string>>();
  const add = (fileId: string, key: string) => { if (live.has(key)) sources.set(fileId, (sources.get(fileId) ?? new Set()).add(key)); };
  for (const view of await store.list('contentLink')) {
    const { source, target } = view.record;
    const key = `${source.type}:${source.id}`;
    if (!view.deleted && target.type === 'attachment') add(target.id, key);
  }
  for (const [noteId, fileIds] of noteFiles) fileIds.forEach(fileId => add(fileId, `note:${noteId}`));
  return new Map([...sources].map(([id, keys]) => [id, keys.size]));
}

// Tasks, events and notes that are neither deleted nor in a deleted module or folder, as "type:id".
async function liveSources(store: RecordDocumentStore, placement: Placement): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const type of ['task', 'event', 'note'] as const) {
    for (const view of await store.list(type)) {
      if (!view.deleted && !placement.isDeleted(placeOf(view.record))) keys.add(`${type}:${view.record.id}`);
    }
  }
  return keys;
}

async function isLive(tx: SqlExecutor, scope: RecordScope, type: 'attachment' | LinkSource['type'], id: string): Promise<boolean> {
  const [row] = await tx.query(`SELECT record_json, deleted FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?`,
    [scope.appDataId, scope.generation, type, id]);
  if (!row || Number(row.deleted) === 1) return false;
  return !(await readPlacement(tx, scope)).isDeleted(placeOf(JSON.parse(String(row.record_json)) as Place));
}

function joining(views: RecordView<'contentLink'>[], source: LinkSource, attachmentId: string): RecordView<'contentLink'>[] {
  return views.filter(view => sameEnd(view.record.source, source) && view.record.target.type === 'attachment' && view.record.target.id === attachmentId);
}

function sameEnd(end: ContentLinkRecord['source'], source: LinkSource): boolean {
  return end.type === source.type && end.id === source.id;
}

const unique = <T>(values: T[]) => [...new Set(values)];
const holders = (noteFiles: ReadonlyMap<string, readonly string[]>, fileId: string) => [...noteFiles].filter(([, ids]) => ids.includes(fileId)).map(([noteId]) => noteId);

async function openDefaultDatabase(name: string): Promise<Database> {
  const { openDatabase } = await import('../../../data/sqlite/openDatabase');
  return openDatabase(name);
}
