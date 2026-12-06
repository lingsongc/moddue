// Stores Automerge task documents, saving each document with its query row, pending upload and receipt in one transaction;
// also reads the local dataset scope those records belong to.
import * as v from 'valibot';
import type { Database, SqlExecutor } from '../data/sqlite/sqlTypes';
import type { TaskRecord } from '../features/tasks/domain/task';
import { canonicalJson, decodeBytes, encodeBytes } from './encoding';
import {
  createTaskDocument, loadTaskDocument, mergeTaskDocuments,
  projectTaskDocument, saveTaskDocument, type TaskDocument, type TaskView,
} from './taskDocument';
import { prepareTaskChange, type TaskEdit } from './taskMutation';
import { initializeTaskRuntime } from './taskRuntime';

export type TaskScope = { appDataId: string; generation: number };

// The one local dataset this device's tasks belong to.
export async function readLocalScope(executor: SqlExecutor): Promise<TaskScope> {
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id.trim()
    || !Number.isSafeInteger(rows[0].generation) || Number(rows[0].generation) < 1) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}
export type TaskSaveRequest = {
  requestId: string;
  taskId: string;
  command: { kind: 'create'; record: TaskRecord } | { kind: 'change'; context: Uint8Array; edit: TaskEdit };
};
// Only the request's shape is checked here; createTaskDocument and prepareTaskChange check the record and edit.
const saveRequestSchema = v.object({
  requestId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  taskId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  command: v.variant('kind', [
    v.strictObject({ kind: v.literal('create'), record: v.unknown() }),
    v.strictObject({ kind: v.literal('change'), context: v.instance(Uint8Array), edit: v.unknown() }),
  ]),
});
export interface TaskDocumentStore {
  read(taskId: string): Promise<{ bytes: Uint8Array; view: TaskView } | null>;
  save(request: TaskSaveRequest): Promise<TaskView>;
  merge(taskId: string, bytes: Uint8Array, source: TaskScope): Promise<TaskView>;
  pending(): Promise<readonly { taskId: string; bytes: Uint8Array; token: string }[]>;
  acknowledge(taskId: string, token: string): Promise<void>;
  receive(tx: SqlExecutor, taskId: string, bytes: Uint8Array, source: TaskScope): Promise<TaskView>;
  acknowledgeInTransaction(tx: SqlExecutor, taskId: string, token: string): Promise<void>;
  createInTransaction(tx: SqlExecutor, record: TaskRecord): Promise<TaskView | null>;
}

export async function createTaskDocumentStore(db: Database, scope: TaskScope): Promise<TaskDocumentStore> {
  if (!scope || typeof scope.appDataId !== 'string' || !scope.appDataId.trim()
    || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid task scope');
  await initializeTaskRuntime();
  const { appDataId, generation } = scope;
  const partition = [appDataId, generation];

  async function load(tx: SqlExecutor, taskId: string): Promise<TaskDocument | null> {
    const [row] = await tx.query('SELECT body FROM sync_task_documents WHERE app_data_id=? AND generation=? AND task_id=?', [...partition, taskId]);
    if (!row) return null;
    const doc = loadTaskDocument(decodeBytes(String(row.body)));
    checkIdentity(doc, taskId);
    return doc;
  }

  function checkIdentity(doc: TaskDocument, taskId: string): void {
    if (doc.id !== taskId || doc.appDataId !== appDataId) throw new Error('Task identity mismatch');
  }

  function checkSource(source: TaskScope): void {
    if (!source || source.appDataId !== appDataId || source.generation !== generation) throw new Error('Task source scope mismatch');
  }

  async function persist(tx: SqlExecutor, doc: TaskDocument, view: TaskView, queueUpload = true): Promise<TaskView> {
    const record = view.record;
    const body = encodeBytes(saveTaskDocument(doc)), token = JSON.stringify(view.heads);
    await tx.execute(`INSERT INTO sync_task_documents VALUES (?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, task_id) DO UPDATE SET body=excluded.body`, [...partition, record.id, body]);
    await tx.execute(`INSERT INTO sync_task_views VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, task_id) DO UPDATE SET title=excluded.title,
      module_id=excluded.module_id, category=excluded.category, status=excluded.status,
      deadline_json=excluded.deadline_json, deleted=excluded.deleted,
      conflicts_json=excluded.conflicts_json, heads_json=excluded.heads_json`,
    [...partition, record.id, record.title, record.moduleId, record.category, record.status,
      record.deadline === null ? null : JSON.stringify(record.deadline), Number(view.deleted), JSON.stringify(view.conflicts), token]);
    if (queueUpload) await tx.execute(`INSERT INTO sync_task_uploads VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(app_data_id, generation, task_id) DO UPDATE SET body=excluded.body, token=excluded.token`,
    [...partition, record.id, body, token]);
    return view;
  }

  // Merges an incoming document into the stored one; an incoming document that adds nothing changes nothing.
  async function mergeIncoming(tx: SqlExecutor, taskId: string, incoming: TaskDocument, queueUpload: (tx: SqlExecutor) => Promise<boolean>) {
    const current = await load(tx, taskId);
    const next = current ? mergeTaskDocuments(current, incoming) : incoming;
    const view = projectTaskDocument(next);
    if (current && sameHeads(projectTaskDocument(current), view)) return view;
    return persist(tx, next, view, await queueUpload(tx));
  }

  function acknowledgeInTransaction(tx: SqlExecutor, taskId: string, token: string): Promise<void> {
    return tx.execute('DELETE FROM sync_task_uploads WHERE app_data_id=? AND generation=? AND task_id=? AND token=?', [...partition, taskId, token]);
  }

  return {
    async read(taskId) {
      const doc = await load(db, taskId);
      return doc ? { bytes: saveTaskDocument(doc), view: projectTaskDocument(doc) } : null;
    },

    async save(input) {
      const request = structuredClone(input);
      const checked = v.safeParse(saveRequestSchema, request);
      if (!checked.success) throw new Error(checked.issues[0].path?.[0]?.key === 'command' ? 'Invalid task command' : 'Invalid task request');
      const { taskId, requestId, command } = request;
      const intent = canonicalJson({ taskId, command: command.kind === 'create' ? command
        : { ...command, context: encodeBytes(command.context) } });
      return db.transaction(async tx => {
        // Receipts precede current-state guards: a committed edit can retry after deletion.
        const [receipt] = await tx.query('SELECT intent, result FROM sync_task_receipts WHERE app_data_id=? AND generation=? AND request_id=?', [...partition, requestId]);
        if (receipt) {
          if (receipt.intent !== intent) throw new Error('Task request ID reused with different intent');
          return JSON.parse(String(receipt.result)) as TaskView;
        }
        const current = await load(tx, taskId);
        const currentView = current && projectTaskDocument(current);
        let next: TaskDocument;
        if (command.kind === 'create') {
          next = createTaskDocument(command.record);
          checkIdentity(next, taskId);
          if (current) throw new Error('Task already exists');
        } else {
          if (!current || !currentView) throw new Error('Missing task');
          if (command.edit?.kind === 'patch' && currentView.deleted) throw new Error('Task is deleted');
          const branch = prepareTaskChange(command.context, command.edit);
          checkIdentity(branch, taskId);
          next = mergeTaskDocuments(current, branch);
        }
        const nextView = projectTaskDocument(next);
        const view = currentView && sameHeads(currentView, nextView) ? currentView : await persist(tx, next, nextView);
        await tx.execute('INSERT INTO sync_task_receipts VALUES (?, ?, ?, ?, ?, ?)',
          [...partition, requestId, taskId, intent, JSON.stringify(view)]);
        return view;
      });
    },

    async merge(taskId, bytes, source) {
      checkSource(source);
      const incoming = loadTaskDocument(bytes);
      checkIdentity(incoming, taskId);
      return db.transaction(tx => mergeIncoming(tx, taskId, incoming, async () => true));
    },

    async pending() {
      const rows = await db.query('SELECT task_id, body, token FROM sync_task_uploads WHERE app_data_id=? AND generation=? ORDER BY task_id', partition);
      return rows.map(row => ({ taskId: String(row.task_id), bytes: decodeBytes(String(row.body)), token: String(row.token) }));
    },

    acknowledge(taskId, token) {
      return acknowledgeInTransaction(db, taskId, token);
    },
    acknowledgeInTransaction,

    // A new document queued for upload, written in the caller's transaction; an existing task ID is left alone.
    async createInTransaction(tx, record) {
      if (await load(tx, record.id)) return null;
      const doc = createTaskDocument(record);
      checkIdentity(doc, record.id);
      return persist(tx, doc, projectTaskDocument(doc));
    },

    // The caller commits this native update with its durable inbox/page progress.
    // A received task is queued for upload only when it already had unsent local changes.
    async receive(tx, taskId, bytes, source) {
      checkSource(source);
      const incoming = loadTaskDocument(bytes);
      checkIdentity(incoming, taskId);
      return mergeIncoming(tx, taskId, incoming, async executor => {
        const pending = await executor.query('SELECT token FROM sync_task_uploads WHERE app_data_id=? AND generation=? AND task_id=?', [...partition, taskId]);
        return pending.length > 0;
      });
    },
  };
}

function sameHeads(left: TaskView, right: TaskView): boolean {
  return canonicalJson(left.heads) === canonicalJson(right.heads);
}
