// Builds a patch, delete or restore change on a task document.
import * as A from '@automerge/automerge';
import type { TaskRecord } from '../features/tasks/domain/task';
import { loadTaskDocument, projectTaskDocument, taskFields, type TaskDocument, type TaskField } from './taskDocument';

export type TaskEdit =
  | { kind: 'patch'; fields: Partial<Pick<TaskRecord, TaskField>> }
  | { kind: 'delete' }
  | { kind: 'restore' };

export function prepareTaskChange(context: Uint8Array, edit: TaskEdit): TaskDocument {
  if (!edit || typeof edit !== 'object' || Array.isArray(edit)) throw new Error('Invalid task edit');
  const doc = loadTaskDocument(context), view = projectTaskDocument(doc);
  const keys = Object.keys(edit).sort().join(',');
  if (edit.kind === 'patch') {
    if (keys !== 'fields,kind' || !edit.fields || typeof edit.fields !== 'object' || Array.isArray(edit.fields)
      || !Object.keys(edit.fields).length || Object.keys(edit.fields).some(key => !taskFields.includes(key as TaskField))) {
      throw new Error('Invalid task patch');
    }
  } else if (!['delete', 'restore'].includes(edit.kind) || keys !== 'kind') throw new Error('Invalid task edit');
  if (edit.kind === 'restore' ? !view.deleted : view.deleted) {
    throw new Error(view.deleted ? 'Task is deleted' : 'Task is live');
  }
  const next = A.change(doc, draft => {
    if (edit.kind === 'patch') Object.assign(draft, structuredClone(edit.fields));
    else draft.trashed = edit.kind === 'delete';
  });
  projectTaskDocument(next);
  return next;
}
