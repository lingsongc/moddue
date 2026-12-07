import type * as A from '@automerge/automerge';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import type { TaskRecord } from '../../src/shared/features/tasks/domain/task';
import type { RecordScope } from '../../src/shared/sync/localRecords';
import {
  createRecordDocument, loadRecordDocument, mergeRecordDocuments, prepareRecordChange, projectRecordDocument, saveRecordDocument,
  type RecordDocument, type RecordEdit,
} from '../../src/shared/sync/recordDocument';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';

export type TaskDocument = A.Doc<TaskRecord & { trashed: boolean }>;
const typed = (doc: RecordDocument) => doc as unknown as TaskDocument;
const stored = (doc: TaskDocument) => doc as unknown as RecordDocument;
type TaskSaveRequest = {
  requestId: string;
  taskId: string;
  command: { kind: 'create'; record: TaskRecord } | { kind: 'change'; context: Uint8Array; edit: RecordEdit };
};

export const createTaskDocument = (record: TaskRecord) => typed(createRecordDocument('task', record));
export const loadTaskDocument = (bytes: Uint8Array) => typed(loadRecordDocument('task', bytes));
export const saveTaskDocument = (doc: TaskDocument) => saveRecordDocument('task', stored(doc));
export const mergeTaskDocuments = (left: TaskDocument, right: TaskDocument) => typed(mergeRecordDocuments('task', stored(left), stored(right)));
export const projectTaskDocument = (doc: TaskDocument) => projectRecordDocument('task', stored(doc));
export const prepareTaskChange = (context: Uint8Array, edit: RecordEdit) => typed(prepareRecordChange('task', context, edit));

// The record store bound to the task kind, with task-shaped calls for the task storage and sync tests.
export async function createTaskDocumentStore(db: Database, scope: RecordScope) {
  const store = await createRecordDocumentStore(db, scope);
  return {
    read: (taskId: string) => store.read('task', taskId),
    save: ({ requestId, taskId, command }: TaskSaveRequest) => store.save({ requestId, type: 'task', id: taskId, command }),
    merge: (taskId: string, bytes: Uint8Array, source: RecordScope) => store.merge('task', taskId, bytes, source),
    async pending() {
      return (await store.pending()).filter(item => item.type === 'task').map(({ id, bytes, token }) => ({ taskId: id, bytes, token }));
    },
    acknowledge: (taskId: string, token: string) => store.acknowledge('task', taskId, token),
  };
}
