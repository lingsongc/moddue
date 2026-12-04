import * as A from '@automerge/automerge';
import { isConsistentDeadline, isTaskStatus, type TaskRecord } from '../features/tasks/domain/task';

export type TaskDocument = A.Doc<TaskRecord & { trashed: boolean }>;
export type TaskField = 'title' | 'moduleId' | 'category' | 'status' | 'deadline';
export type TaskView = {
  record: TaskRecord;
  deleted: boolean;
  conflicts: Partial<Record<TaskField, readonly unknown[]>>;
  heads: readonly string[];
};

export class IncompatibleTaskRootsError extends Error {
  constructor() { super('Incompatible task roots'); }
}

export const taskFields: readonly TaskField[] = ['title', 'moduleId', 'category', 'status', 'deadline'];
const identityFields = ['schemaVersion', 'id', 'appDataId'] as const;
const keys = [...identityFields, ...taskFields, 'trashed'].sort();

export function createTaskDocument(record: TaskRecord): TaskDocument {
  const doc = A.from({ ...structuredClone(record), trashed: false });
  projectTaskDocument(doc);
  return doc;
}

export function saveTaskDocument(doc: TaskDocument): Uint8Array {
  projectTaskDocument(doc);
  return A.save(doc);
}

export function loadTaskDocument(bytes: Uint8Array): TaskDocument {
  const doc = A.load<TaskRecord & { trashed: boolean }>(bytes);
  projectTaskDocument(doc);
  return doc;
}

export function mergeTaskDocuments(left: TaskDocument, right: TaskDocument): TaskDocument {
  projectTaskDocument(left);
  projectTaskDocument(right);
  if (taskRoot(left) !== taskRoot(right)) throw new IncompatibleTaskRootsError();
  const doc = A.merge(A.clone(left), A.clone(right));
  projectTaskDocument(doc);
  return doc;
}

export function projectTaskDocument(doc: TaskDocument): TaskView {
  if (A.getMissingDeps(doc, []).length) throw new Error('Incomplete task document');
  const root = A.view(doc, [taskRoot(doc)]);
  validateValues(A.toJS(root));
  if (root.trashed !== false) throw new Error('Invalid task creation');
  const current = A.toJS(doc);
  validateValues(current);
  for (const key of identityFields) {
    if (current[key] !== root[key] || Object.values(A.getConflicts(doc, key) ?? {}).some(v => v !== root[key])) {
      throw new Error('Invalid task identity');
    }
  }
  validateDeadlineConflicts(doc);
  const conflicts: TaskView['conflicts'] = {};
  for (const key of taskFields) {
    const values = Object.values(A.getConflicts(doc, key) ?? { current: doc[key] });
    const distinct = new Map<string, unknown>();
    for (const value of values) {
      validateValues({ ...current, [key]: value });
      const plain = structuredClone(value);
      distinct.set(canonicalTaskValue(plain), plain);
    }
    if (distinct.size > 1) conflicts[key] = [...distinct].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, value]) => value);
  }
  const trashValues = Object.values(A.getConflicts(doc, 'trashed') ?? { current: doc.trashed });
  if (trashValues.some(value => typeof value !== 'boolean')) throw new Error('Invalid task lifecycle');
  const { trashed: _, ...record } = current;
  return { record, deleted: trashValues.some(value => value === true), conflicts, heads: A.getHeads(doc).sort() };
}

function validateDeadlineConflicts(doc: TaskDocument): void {
  // A read-only change callback exposes native proxies for losing map alternatives too.
  // Outside it getConflicts materializes losing maps without the state needed for nested reads.
  A.change(A.clone(doc), draft => {
    for (const value of Object.values(A.getConflicts(draft, 'deadline') ?? { current: draft.deadline })) {
      if (value === null || typeof value !== 'object') continue;
      for (const component of Object.keys(value)) {
        const nested = A.getConflicts(value as A.Doc<Record<string, unknown>>, component);
        if (nested && Object.keys(nested).length > 1) throw new Error('Invalid nested deadline conflict');
      }
    }
  });
}

// Native root hashes distinguish unrelated creations without a second causal graph.
function taskRoot(doc: TaskDocument): string {
  const roots = A.getAllChanges(doc).map(A.decodeChange).filter(change => change.deps.length === 0);
  if (roots.length !== 1) throw new Error('Invalid task root');
  return roots[0].hash;
}

function validateValues(value: TaskRecord & { trashed: boolean }): void {
  const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
  if (JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(keys)
    || value.schemaVersion !== 1 || !text(value.id) || !text(value.appDataId)
    || !text(value.title) || !text(value.category) || !isTaskStatus(value.status)
    || (value.moduleId !== null && !text(value.moduleId)) || typeof value.trashed !== 'boolean'
    || (value.deadline !== null && !isConsistentDeadline(value.deadline))) throw new Error('Invalid task data');
}

export function canonicalTaskValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalTaskValue).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalTaskValue((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
