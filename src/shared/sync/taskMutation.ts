// Builds a patch, delete or restore change on a task document.
import * as A from '@automerge/automerge';
import * as v from 'valibot';
import { taskFieldsSchema } from '../features/tasks/domain/task';
import { loadTaskDocument, projectTaskDocument, type TaskDocument } from './taskDocument';

const taskEditSchema = v.variant('kind', [
  v.strictObject({
    kind: v.literal('patch'),
    fields: v.pipe(v.partial(taskFieldsSchema), v.check(fields => Object.keys(fields).length > 0, 'Invalid task patch')),
  }),
  v.strictObject({ kind: v.literal('delete') }),
  v.strictObject({ kind: v.literal('restore') }),
], 'Invalid task edit');

export type TaskEdit = v.InferOutput<typeof taskEditSchema>;

export function prepareTaskChange(context: Uint8Array, edit: TaskEdit): TaskDocument {
  if (!v.is(taskEditSchema, edit)) throw new Error('Invalid task edit');
  const doc = loadTaskDocument(context), view = projectTaskDocument(doc);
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
