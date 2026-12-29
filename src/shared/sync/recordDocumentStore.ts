// Stores every synced record kind in the shared record tables, saving each document with its query row, pending upload
// and receipt in one transaction. Several saves can commit together, such as a module and its classes. Documents received
// from another device are merged in the caller's transaction, alongside its sync progress.
import * as A from '@automerge/automerge';
import * as v from 'valibot';
import { recordKinds, recordTypes, type RecordType, type SyncedRecords } from './recordKinds';
import type { Database, SqlExecutor } from '../data/sqlite/sqlTypes';
import { canonicalJson, decodeBytes, encodeBytes, sha256Hex } from './encoding';
import {
  createRecordDocument, loadRecordDocument, mergeRecordDocuments, prepareRecordChange, projectRecordDocument,
  saveRecordDocument, type RecordDocument, type RecordEdit, type RecordView,
} from './recordDocument';
import { RecordDeletedError } from './liveRecords';
import type { RecordScope } from './localRecords';
import { initializeTaskRuntime } from './taskRuntime';

export type RecordSaveRequest<T extends RecordType = RecordType> = {
  requestId: string;
  type: T;
  id: string;
  command: { kind: 'create'; record: SyncedRecords[T] } | { kind: 'change'; context: Uint8Array; edit: RecordEdit };
};
// Only the request's shape is checked here; the record document checks the record and edit.
const saveRequestSchema = v.object({
  requestId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  type: v.picklist(recordTypes),
  id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  command: v.variant('kind', [
    v.strictObject({ kind: v.literal('create'), record: v.unknown() }),
    v.strictObject({ kind: v.literal('change'), context: v.instance(Uint8Array), edit: v.unknown() }),
  ]),
});

/** createdAt is when the record's first change was made, in seconds. */
export type ListedRecord<T extends RecordType> = RecordView<T> & { createdAt: number };

export interface RecordDocumentStore {
  read<T extends RecordType>(type: T, id: string): Promise<{ bytes: Uint8Array; view: RecordView<T> } | null>;
  readInTransaction<T extends RecordType>(tx: SqlExecutor, type: T, id: string): Promise<{ bytes: Uint8Array; view: RecordView<T> } | null>;
  creationTime(type: RecordType, id: string): Promise<number>;
  list<T extends RecordType>(type: T, parentId?: string): Promise<ListedRecord<T>[]>;
  save<T extends RecordType>(request: RecordSaveRequest<T>): Promise<RecordView<T>>;
  saveAll(requests: readonly RecordSaveRequest[]): Promise<RecordView[]>;
  saveAllInTransaction(tx: SqlExecutor, requests: readonly RecordSaveRequest[]): Promise<RecordView[]>;
  merge<T extends RecordType>(type: T, id: string, bytes: Uint8Array, source: RecordScope): Promise<RecordView<T>>;
  pending(): Promise<readonly { type: RecordType; id: string; bytes: Uint8Array; token: string }[]>;
  acknowledge(type: RecordType, id: string, token: string): Promise<void>;
  acknowledgeInTransaction(tx: SqlExecutor, type: RecordType, id: string, token: string): Promise<void>;
  receive<T extends RecordType>(tx: SqlExecutor, type: T, id: string, bytes: Uint8Array, source: RecordScope): Promise<RecordView<T>>;
  createInTransaction<T extends RecordType>(tx: SqlExecutor, type: T, record: SyncedRecords[T]): Promise<RecordView<T> | null>;
}

export async function createRecordDocumentStore(db: Database, scope: RecordScope): Promise<RecordDocumentStore> {
  if (!scope || typeof scope.appDataId !== 'string' || !scope.appDataId.trim()
    || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid record scope');
  await initializeTaskRuntime();
  const { appDataId, generation } = scope;
  const partition = [appDataId, generation];

  async function load(tx: SqlExecutor, type: RecordType, id: string): Promise<RecordDocument | null> {
    const [row] = await tx.query('SELECT body FROM sync_record_documents WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?',
      [...partition, type, id]);
    if (!row) return null;
    const doc = loadRecordDocument(type, decodeBytes(String(row.body)));
    checkIdentity(doc, id);
    return doc;
  }

  async function readInTransaction<T extends RecordType>(tx: SqlExecutor, type: T, id: string): Promise<{ bytes: Uint8Array; view: RecordView<T> } | null> {
    const doc = await load(tx, type, id);
    return doc ? { bytes: saveRecordDocument(type, doc), view: projectRecordDocument(type, doc) } : null;
  }

  function checkIdentity(doc: RecordDocument, id: string): void {
    if (doc.id !== id || doc.appDataId !== appDataId) throw new Error('Record identity mismatch');
  }

  async function persist<T extends RecordType>(tx: SqlExecutor, type: T, doc: RecordDocument, view: RecordView<T>, queueUpload = true): Promise<RecordView<T>> {
    const { record } = view, parentKey = recordKinds[type].parent;
    const body = encodeBytes(saveRecordDocument(type, doc)), token = JSON.stringify(view.heads);
    await tx.execute(`INSERT INTO sync_record_documents VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, entity_type, entity_id) DO UPDATE SET body=excluded.body`, [...partition, type, record.id, body]);
    await tx.execute(`INSERT INTO sync_record_views VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, entity_type, entity_id) DO UPDATE SET parent_id=excluded.parent_id, record_json=excluded.record_json,
      deleted=excluded.deleted, conflicts_json=excluded.conflicts_json, heads_json=excluded.heads_json, created_at=excluded.created_at`,
    [...partition, type, record.id, parentKey ? String((record as Record<string, unknown>)[parentKey]) : null,
      JSON.stringify(record), Number(view.deleted), JSON.stringify(view.conflicts), token, firstChangeTime(doc)]);
    if (queueUpload) await tx.execute(`INSERT INTO sync_record_uploads VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, entity_type, entity_id) DO UPDATE SET body=excluded.body, token=excluded.token`,
    [...partition, type, record.id, body, token]);
    return view;
  }

  async function saveOne(tx: SqlExecutor, input: RecordSaveRequest): Promise<RecordView> {
    const request = structuredClone(input);
    const checked = v.safeParse(saveRequestSchema, request);
    if (!checked.success) throw new Error(checked.issues[0].path?.[0]?.key === 'command' ? 'Invalid record command' : 'Invalid record request');
    const { requestId, type, id, command } = request;
    const { smallReceipts } = recordKinds[type];
    // A small receipt leaves out the version the change was made from, which a retry may have read again since.
    const intent = smallReceipts
      ? await sha256Hex(canonicalJson({ type, id, command: command.kind === 'create' ? command : { kind: command.kind, edit: command.edit } }))
      : canonicalJson({ type, id, command: command.kind === 'create' ? command : { ...command, context: encodeBytes(command.context) } });
    // Receipts precede current-state guards: a committed edit can retry after deletion.
    const [receipt] = await tx.query('SELECT intent, result FROM sync_record_receipts WHERE app_data_id=? AND generation=? AND request_id=?',
      [...partition, requestId]);
    if (receipt) {
      if (receipt.intent !== intent) throw new Error('Record request ID reused with different intent');
      if (!smallReceipts) return JSON.parse(String(receipt.result)) as RecordView;
    }
    const current = await load(tx, type, id);
    const currentView = current && projectRecordDocument(type, current);
    if (receipt && currentView) return currentView;
    let next: RecordDocument;
    if (command.kind === 'create') {
      next = createRecordDocument(type, command.record);
      checkIdentity(next, id);
      if (current) throw new Error('Record already exists');
    } else {
      if (!current || !currentView) throw new Error('Missing record');
      if (command.edit?.kind === 'patch' && currentView.deleted) throw new RecordDeletedError();
      const branch = prepareRecordChange(type, command.context, command.edit);
      checkIdentity(branch, id);
      next = mergeRecordDocuments(type, current, branch);
    }
    const nextView = projectRecordDocument(type, next);
    const view = currentView && sameHeads(currentView, nextView) ? currentView : await persist(tx, type, next, nextView);
    await tx.execute('INSERT INTO sync_record_receipts VALUES (?, ?, ?, ?, ?, ?, ?)',
      [...partition, requestId, type, id, intent, JSON.stringify(smallReceipts ? { heads: [] } : view)]);
    return view;
  }

  function checkIncoming(type: RecordType, id: string, bytes: Uint8Array, source: RecordScope): RecordDocument {
    if (!source || source.appDataId !== appDataId || source.generation !== generation) throw new Error('Record source scope mismatch');
    const incoming = loadRecordDocument(type, bytes);
    checkIdentity(incoming, id);
    return incoming;
  }

  // Merges an incoming document into the stored one; an incoming document that adds nothing changes nothing.
  async function mergeIncoming<T extends RecordType>(tx: SqlExecutor, type: T, id: string, incoming: RecordDocument,
    queueUpload: (tx: SqlExecutor) => Promise<boolean>): Promise<RecordView<T>> {
    const current = await load(tx, type, id);
    const next = current ? mergeRecordDocuments(type, current, incoming) : incoming;
    const view = projectRecordDocument(type, next);
    if (current && sameHeads(projectRecordDocument(type, current), view)) return view;
    return persist(tx, type, next, view, await queueUpload(tx));
  }

  function acknowledgeInTransaction(tx: SqlExecutor, type: RecordType, id: string, token: string): Promise<void> {
    return tx.execute('DELETE FROM sync_record_uploads WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=? AND token=?',
      [...partition, type, id, token]);
  }

  // Written in the caller's transaction, so other device-local state can commit with the records.
  async function saveAllInTransaction(tx: SqlExecutor, requests: readonly RecordSaveRequest[]): Promise<RecordView[]> {
    if (!Array.isArray(requests) || requests.length === 0) throw new Error('Invalid record request');
    if (new Set(requests.map(request => request?.requestId)).size !== requests.length) throw new Error('Repeated record request ID');
    const views: RecordView[] = [];
    for (const request of requests) views.push(await saveOne(tx, request));
    return views;
  }

  function saveAll(requests: readonly RecordSaveRequest[]): Promise<RecordView[]> {
    return db.transaction(tx => saveAllInTransaction(tx, requests));
  }

  return {
    read: (type, id) => readInTransaction(db, type, id),
    readInTransaction,

    // In seconds; 0 when the record is missing.
    async creationTime(type, id) {
      const [row] = await db.query('SELECT created_at FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?',
        [...partition, type, id]);
      return row ? Number(row.created_at) : 0;
    },

    async list(type, parentId) {
      const rows = parentId === undefined
        ? await db.query('SELECT record_json, deleted, conflicts_json, heads_json, created_at FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? ORDER BY entity_id',
          [...partition, type])
        : await db.query('SELECT record_json, deleted, conflicts_json, heads_json, created_at FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND parent_id=? ORDER BY entity_id',
          [...partition, type, parentId]);
      return rows.map(row => ({
        record: JSON.parse(String(row.record_json)), deleted: Number(row.deleted) === 1,
        conflicts: JSON.parse(String(row.conflicts_json)), heads: JSON.parse(String(row.heads_json)),
        createdAt: Number(row.created_at),
      }));
    },

    async save(request) {
      return (await saveAll([request]))[0] as RecordView<typeof request.type>;
    },
    saveAll,
    saveAllInTransaction,

    async merge(type, id, bytes, source) {
      const incoming = checkIncoming(type, id, bytes, source);
      return db.transaction(tx => mergeIncoming(tx, type, id, incoming, async () => true));
    },

    // A received record is queued for upload only when it already had unsent local changes.
    async receive(tx, type, id, bytes, source) {
      const incoming = checkIncoming(type, id, bytes, source);
      return mergeIncoming(tx, type, id, incoming, async executor => (await executor.query(
        'SELECT token FROM sync_record_uploads WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?', [...partition, type, id])).length > 0);
    },

    // A new document queued for upload; an existing record ID is left alone.
    async createInTransaction(tx, type, record) {
      if (await load(tx, type, record.id)) return null;
      const doc = createRecordDocument(type, record);
      checkIdentity(doc, record.id);
      return persist(tx, type, doc, projectRecordDocument(type, doc));
    },

    async pending() {
      const rows = await db.query('SELECT entity_type, entity_id, body, token FROM sync_record_uploads WHERE app_data_id=? AND generation=? ORDER BY entity_type, entity_id', partition);
      return rows.map(row => ({ type: String(row.entity_type) as RecordType, id: String(row.entity_id), bytes: decodeBytes(String(row.body)), token: String(row.token) }));
    },

    acknowledge(type, id, token) {
      return acknowledgeInTransaction(db, type, id, token);
    },
    acknowledgeInTransaction,
  };
}

function firstChangeTime(doc: RecordDocument): number {
  for (const bytes of A.getAllChanges(doc)) {
    const change = A.decodeChange(bytes);
    if (change.deps.length === 0) return change.time;
  }
  return 0;
}

function sameHeads(left: RecordView, right: RecordView): boolean {
  return canonicalJson(left.heads) === canonicalJson(right.heads);
}
