// Saves and lists the annotations of one PDF as synced records, one user action at a time. Saves are announced on their own
// channel, because a change to the main database reloads every screen; its messages carry only the PDF's ID.
import { notifyChange, subscribeToChanges } from '../../../data/changeNotifications';
import { createManagedDatabase } from '../../../data/sqlite/managedDatabase';
import type { Database } from '../../../data/sqlite/sqlTypes';
import { isItemLive, RecordDeletedError } from '../../../sync/liveRecords';
import { readLocalScope } from '../../../sync/localRecords';
import type { RecordEdit } from '../../../sync/recordDocument';
import { createRecordDocumentStore } from '../../../sync/recordDocumentStore';
import type { ModuleItemRepositoryOptions } from '../../entries/data-access/moduleItemRepository';
import type { AnnotationFields, AnnotationRecord } from '../domain/annotation';

export type AnnotationChange =
  | { kind: 'create'; record: AnnotationRecord }
  | { kind: 'patch'; id: string; fields: Partial<AnnotationFields> }
  | { kind: 'delete' | 'restore'; id: string };

export interface AnnotationRepository {
  /** The PDF's annotations that aren't deleted themselves, whether or not the PDF is. */
  list(attachmentId: string): Promise<AnnotationRecord[]>;
  /** Whether the PDF, or a folder or module it is in, is deleted, so nothing can be saved to it. */
  isPdfDeleted(attachmentId: string): Promise<boolean>;
  /**
   * One user action, saved together. Refuses a PDF that is missing or deleted. An annotation already deleted, perhaps on
   * another device, stays deleted, and edits to it are left out.
   */
  save(attachmentId: string, changes: readonly AnnotationChange[], requestId: string): Promise<void>;
  /** Hears saves here and in other tabs, records arriving by sync, and changes that can delete or restore the PDF. */
  subscribe(attachmentId: string, listener: () => void): () => void;
  /** Hears this page's own saves, for the sync timer. */
  subscribeSaves(listener: () => void): () => void;
  /** Tells the rest of the app that a PDF's annotations changed. */
  announce(): void;
}

/** The changes to the main database that can add to a PDF's annotations, or delete or restore the PDF. */
const placeTopics = ['sync', 'attachments', 'folders', 'academic'];

const channelOf = (databaseName: string) => `${databaseName}:annotations`;

/** Hears saved annotations of any PDF, here and in other tabs. */
export const onAnnotationsSaved = (databaseName: string, listener: (attachmentId: string) => void) =>
  subscribeToChanges(channelOf(databaseName), listener);

export function createAnnotationRepository(databaseName = 'moddue', options: ModuleItemRepositoryOptions = {}): AnnotationRepository {
  const managedDatabase = options.managedDatabase ?? createManagedDatabase(() => (options.openDatabase ?? openDefaultDatabase)(databaseName));
  const saveListeners = new Set<() => void>();

  return {
    list(attachmentId) {
      return managedDatabase.run(async database => {
        const store = await createRecordDocumentStore(database, await readLocalScope(database));
        return (await store.list('annotation', attachmentId)).filter(view => !view.deleted).map(view => view.record)
          .sort((a, b) => a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
      });
    },

    isPdfDeleted(attachmentId) {
      return managedDatabase.run(async database => !await isItemLive(database, await readLocalScope(database), 'attachment', attachmentId));
    },

    async save(attachmentId, changes, requestId) {
      if (changes.length === 0) return;
      await managedDatabase.run(async database => {
        const scope = await readLocalScope(database);
        const store = await createRecordDocumentStore(database, scope);
        await database.transaction(async tx => {
          // Checked in the transaction, so a deletion in another tab can't slip in between.
          if (!await isItemLive(tx, scope, 'attachment', attachmentId)) throw new RecordDeletedError();
          for (const [index, change] of changes.entries()) {
            const request = { requestId: `${requestId}:${index}`, type: 'annotation' } as const;
            if (change.kind === 'create') {
              if (change.record.attachmentId !== attachmentId) throw new Error('Annotation of another PDF');
              const record = { ...change.record, appDataId: scope.appDataId };
              await store.saveAllInTransaction(tx, [{ ...request, id: record.id, command: { kind: 'create', record } }]);
              continue;
            }
            const stored = await store.readInTransaction(tx, 'annotation', change.id);
            if (!stored) throw new Error('Missing annotation');
            if (stored.view.record.attachmentId !== attachmentId) throw new Error('Annotation of another PDF');
            if (stored.view.deleted !== (change.kind === 'restore')) continue;
            const edit: RecordEdit = change.kind === 'patch' ? { kind: 'patch', fields: change.fields } : { kind: change.kind };
            await store.saveAllInTransaction(tx, [{ ...request, id: change.id, command: { kind: 'change', context: stored.bytes, edit } }]);
          }
        });
      });
      notifyChange(channelOf(databaseName), attachmentId);
      for (const listener of saveListeners) {
        try { listener(); } catch { /* A listener cannot undo a committed save. */ }
      }
    },

    subscribe(attachmentId, listener) {
      const unsubscribeSaved = onAnnotationsSaved(databaseName, saved => { if (saved === attachmentId) listener(); });
      const unsubscribeSync = subscribeToChanges(databaseName, topic => { if (placeTopics.includes(topic)) listener(); });
      return () => { unsubscribeSaved(); unsubscribeSync(); };
    },

    subscribeSaves(listener) {
      saveListeners.add(listener);
      return () => { saveListeners.delete(listener); };
    },

    announce: () => notifyChange(databaseName, 'annotations'),
  };
}

async function openDefaultDatabase(name: string): Promise<Database> {
  const { openDatabase } = await import('../../../data/sqlite/openDatabase');
  return openDatabase(name);
}
