// Links between files and the tasks and events they belong to, kept as synced content link records that copy and own
// nothing. Each device creates its own records, so one pair can have several; a pair is linked while any live record joins
// it, and unlinking deletes them all.
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { notifyChange } from '../../../data/changeNotifications';
import { RecordDeletedError } from '../../../sync/liveRecords';
import { readLocalScope, type RecordScope } from '../../../sync/localRecords';
import { createRecordDocumentStore, type RecordDocumentStore, type RecordSaveRequest } from '../../../sync/recordDocumentStore';
import type { RecordView } from '../../../sync/recordDocument';
import type { ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { ContentLinkRecord, LinkSource } from '../domain/contentLink';

export interface LinkRepository {
  /** Links the file to the task or event unless a live link joins them; refuses a missing or deleted file, task or event. */
  link(source: LinkSource, attachmentId: string): Promise<void>;
  /** Deletes every live link record joining them. */
  unlink(source: LinkSource, attachmentId: string): Promise<void>;
  /** The files the task or event links to, once each, whatever state the task or event is in. */
  filesOf(source: LinkSource): Promise<string[]>;
  /** The live tasks and events (not deleted, module not deleted) the file links to, once each. */
  sourcesOf(attachmentId: string): Promise<LinkSource[]>;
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
      return read(async store => {
        const live = await liveSources(store);
        const keys = unique((await store.list('contentLink'))
          .filter(view => !view.deleted && view.record.target.type === 'attachment' && view.record.target.id === attachmentId)
          .map(view => `${view.record.source.type}:${view.record.source.id}`)
          .filter(key => live.has(key)));
        return keys.map(key => {
          const [type, ...id] = key.split(':');
          return { type: type as LinkSource['type'], id: id.join(':') };
        });
      });
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },
  };
}

/** For each file, how many live tasks and events link to it. */
export async function liveLinkCounts(store: RecordDocumentStore): Promise<Map<string, number>> {
  const live = await liveSources(store);
  const sources = new Map<string, Set<string>>();
  for (const view of await store.list('contentLink')) {
    const { source, target } = view.record;
    const key = `${source.type}:${source.id}`;
    if (view.deleted || target.type !== 'attachment' || !live.has(key)) continue;
    sources.set(target.id, (sources.get(target.id) ?? new Set()).add(key));
  }
  return new Map([...sources].map(([id, keys]) => [id, keys.size]));
}

// Tasks and events that are neither deleted nor in a deleted module, as "type:id".
async function liveSources(store: RecordDocumentStore): Promise<Set<string>> {
  const deletedModules = new Set((await store.list('module')).filter(view => view.deleted).map(view => view.record.id));
  const keys = new Set<string>();
  for (const type of ['task', 'event'] as const) {
    for (const view of await store.list(type)) {
      if (!view.deleted && !(view.record.moduleId && deletedModules.has(view.record.moduleId))) keys.add(`${type}:${view.record.id}`);
    }
  }
  return keys;
}

async function isLive(tx: SqlExecutor, scope: RecordScope, type: 'attachment' | 'task' | 'event', id: string): Promise<boolean> {
  const [row] = await tx.query(`SELECT record_json, deleted FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?`,
    [scope.appDataId, scope.generation, type, id]);
  if (!row || Number(row.deleted) === 1) return false;
  const { moduleId } = JSON.parse(String(row.record_json)) as { moduleId: string | null };
  if (moduleId === null) return true;
  const [module] = await tx.query(`SELECT deleted FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type='module' AND entity_id=?`,
    [scope.appDataId, scope.generation, moduleId]);
  return Number(module?.deleted ?? 0) === 0;
}

function joining(views: RecordView<'contentLink'>[], source: LinkSource, attachmentId: string): RecordView<'contentLink'>[] {
  return views.filter(view => sameEnd(view.record.source, source) && view.record.target.type === 'attachment' && view.record.target.id === attachmentId);
}

function sameEnd(end: ContentLinkRecord['source'], source: LinkSource): boolean {
  return end.type === source.type && end.id === source.id;
}

const unique = <T>(values: T[]) => [...new Set(values)];

async function openDefaultDatabase(name: string): Promise<Database> {
  const { openDatabase } = await import('../../../data/sqlite/openDatabase');
  return openDatabase(name);
}
