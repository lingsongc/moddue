import type { Database, SqlExecutor } from '../data/sqlite/sqlTypes';
import type { TaskRecord } from '../features/tasks/domain/task';
import {
  canonicalTaskValue, createTaskDocument, loadTaskDocument, mergeTaskDocuments,
  projectTaskDocument, saveTaskDocument, type TaskDocument, type TaskView,
} from './taskDocument';
import { prepareTaskChange, type TaskEdit } from './taskMutation';
import { taskDocumentTables } from './taskDocumentSchema';
import { initializeTaskRuntime } from './taskRuntime';

export type TaskScope = { appDataId: string; generation: number };
export type TaskSaveRequest = {
  requestId: string;
  taskId: string;
  command: { kind: 'create'; record: TaskRecord; createdAt?: string } | { kind: 'change'; context: Uint8Array; edit: TaskEdit };
};
export interface TaskDocumentStore {
  read(taskId: string): Promise<{ bytes: Uint8Array; view: TaskView } | null>;
  save(request: TaskSaveRequest): Promise<TaskView>;
  merge(taskId: string, bytes: Uint8Array, source: TaskScope): Promise<TaskView>;
  pending(): Promise<readonly { taskId: string; bytes: Uint8Array; token: string }[]>;
  acknowledge(taskId: string, token: string): Promise<void>;
  receive(tx: SqlExecutor, taskId: string, bytes: Uint8Array, source: TaskScope): Promise<TaskView>;
  acknowledgeInTransaction(tx: SqlExecutor, taskId: string, token: string): Promise<void>;
}

export async function createTaskDocumentStore(db: Database, scope: TaskScope): Promise<TaskDocumentStore> {
  if (!scope || typeof scope.appDataId !== 'string' || !scope.appDataId.trim()
    || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid task scope');
  await initializeTaskRuntime();
  const { appDataId, generation } = scope;
  const partition = [appDataId, generation];
  await db.transaction(async tx => {
    for (const statement of taskDocumentTables) await tx.execute(statement);
  });

  async function load(tx: SqlExecutor, taskId: string): Promise<TaskDocument | null> {
    const [row] = await tx.query('SELECT body FROM sync_task_documents WHERE app_data_id=? AND generation=? AND task_id=?', [...partition, taskId]);
    if (!row) return null;
    const doc = loadTaskDocument(decode(String(row.body)));
    checkIdentity(doc, taskId);
    return doc;
  }

  function checkIdentity(doc: TaskDocument, taskId: string): void {
    if (doc.id !== taskId || doc.appDataId !== appDataId) throw new Error('Task identity mismatch');
  }

  async function persist(tx: SqlExecutor, doc: TaskDocument, queueUpload = true): Promise<TaskView> {
    const view = projectTaskDocument(doc), record = view.record;
    const body = encode(saveTaskDocument(doc)), token = JSON.stringify(view.heads);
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
      if (!request || typeof request.requestId !== 'string' || !request.requestId.trim()
        || typeof request.taskId !== 'string' || !request.taskId.trim() || !request.command) throw new Error('Invalid task request');
      const { taskId, requestId, command } = request;
      const commandKeys = Object.keys(command).sort().join(',');
      if (command.kind === 'create' ? !['kind,record', 'createdAt,kind,record'].includes(commandKeys)
        || ('createdAt' in command && (typeof command.createdAt !== 'string' || !Number.isFinite(Date.parse(command.createdAt))))
        : command.kind !== 'change' || commandKeys !== 'context,edit,kind' || !(command.context instanceof Uint8Array)) {
        throw new Error('Invalid task command');
      }
      const intent = canonicalTaskValue({ taskId, command: command.kind === 'create' ? command
        : { ...command, context: encode(command.context) } });
      return db.transaction(async tx => {
        // Receipts precede current-state guards: a committed edit can retry after deletion.
        const [receipt] = await tx.query('SELECT intent, result FROM sync_task_receipts WHERE app_data_id=? AND generation=? AND request_id=?', [...partition, requestId]);
        if (receipt) {
          if (receipt.intent !== intent) throw new Error('Task request ID reused with different intent');
          return JSON.parse(String(receipt.result)) as TaskView;
        }
        const current = await load(tx, taskId);
        let next: TaskDocument;
        if (command.kind === 'create') {
          next = createTaskDocument(command.record);
          checkIdentity(next, taskId);
          if (current) throw new Error('Task already exists');
        } else {
          if (!current) throw new Error('Missing task');
          if (command.edit?.kind === 'patch' && projectTaskDocument(current).deleted) throw new Error('Task is deleted');
          const branch = prepareTaskChange(command.context, command.edit);
          checkIdentity(branch, taskId);
          next = mergeTaskDocuments(current, branch);
        }
        const view = current && canonicalTaskValue(projectTaskDocument(current).heads) === canonicalTaskValue(projectTaskDocument(next).heads)
          ? projectTaskDocument(current) : await persist(tx, next);
        await tx.execute('INSERT INTO sync_task_receipts VALUES (?, ?, ?, ?, ?, ?)',
          [...partition, requestId, taskId, intent, JSON.stringify(view)]);
        return view;
      });
    },

    async merge(taskId, bytes, source) {
      if (!source || source.appDataId !== appDataId || source.generation !== generation) throw new Error('Task source scope mismatch');
      const incoming = loadTaskDocument(bytes);
      checkIdentity(incoming, taskId);
      return db.transaction(async tx => {
        const current = await load(tx, taskId);
        const next = current ? mergeTaskDocuments(current, incoming) : incoming;
        if (current && canonicalTaskValue(projectTaskDocument(next).heads) === canonicalTaskValue(projectTaskDocument(current).heads)) {
          return projectTaskDocument(current);
        }
        return persist(tx, next);
      });
    },

    async pending() {
      const rows = await db.query('SELECT task_id, body, token FROM sync_task_uploads WHERE app_data_id=? AND generation=? ORDER BY task_id', partition);
      return rows.map(row => ({ taskId: String(row.task_id), bytes: decode(String(row.body)), token: String(row.token) }));
    },

    acknowledge(taskId, token) {
      return acknowledgeInTransaction(db, taskId, token);
    },
    acknowledgeInTransaction,

    // The caller commits this native update with its durable inbox/page progress.
    async receive(tx, taskId, bytes, source) {
      if (source.appDataId !== appDataId || source.generation !== generation) throw new Error('Task source scope mismatch');
      const incoming = loadTaskDocument(bytes);
      checkIdentity(incoming, taskId);
      const current = await load(tx, taskId);
      const next = current ? mergeTaskDocuments(current, incoming) : incoming;
      if (current && canonicalTaskValue(projectTaskDocument(next).heads) === canonicalTaskValue(projectTaskDocument(current).heads)) return projectTaskDocument(current);
      const pending = await tx.query('SELECT token FROM sync_task_uploads WHERE app_data_id=? AND generation=? AND task_id=?', [...partition, taskId]);
      return persist(tx, next, pending.length > 0);
    },
  };
}

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decode(body: string): Uint8Array {
  return Uint8Array.from(atob(body), character => character.charCodeAt(0));
}
