// Automerge documents for every synced record kind: create, load, merge,
// validate into a projected view with conflicts, and build patch, delete and restore changes.
import * as A from '@automerge/automerge';
import * as v from 'valibot';
import { recordKinds, type RecordType, type SyncedRecords } from './recordKinds';
import { canonicalJson } from './encoding';

type StoredRecord = { [key: string]: unknown; id: string; appDataId: string; trashed: boolean };
export type RecordDocument = A.Doc<StoredRecord>;
export type RecordView<T extends RecordType = RecordType> = {
  record: SyncedRecords[T];
  deleted: boolean;
  conflicts: Partial<Record<string, readonly unknown[]>>;
  heads: readonly string[];
};
export type RecordEdit = { kind: 'patch'; fields: Record<string, unknown> } | { kind: 'delete' } | { kind: 'restore' };

export class IncompatibleRecordRootsError extends Error {
  constructor() { super('Incompatible record roots'); }
}

// Two valid documents whose combined fields break a record rule, such as a class ending before it starts.
export class InvalidMergedRecordError extends Error {
  constructor() { super('Merged record is invalid'); }
}

const identityFields = ['schemaVersion', 'id', 'appDataId'] as const;
// Automerge documents are immutable snapshots, so a projection or root hash never changes for one object.
const views = new WeakMap<RecordDocument, RecordView>();
const roots = new WeakMap<RecordDocument, string>();

export function createRecordDocument<T extends RecordType>(type: T, record: SyncedRecords[T]): RecordDocument {
  const doc = A.from<StoredRecord>({ ...(stored(type, record as unknown as Record<string, unknown>) as StoredRecord), trashed: false });
  projectRecordDocument(type, doc);
  return doc;
}

export function saveRecordDocument(type: RecordType, doc: RecordDocument): Uint8Array {
  projectRecordDocument(type, doc);
  return A.save(doc);
}

export function loadRecordDocument(type: RecordType, bytes: Uint8Array): RecordDocument {
  const doc = A.load<StoredRecord>(bytes);
  projectRecordDocument(type, doc);
  return doc;
}

export function mergeRecordDocuments(type: RecordType, left: RecordDocument, right: RecordDocument): RecordDocument {
  projectRecordDocument(type, left);
  projectRecordDocument(type, right);
  const root = recordRoot(left);
  if (root !== recordRoot(right)) throw new IncompatibleRecordRootsError();
  const doc = A.merge(A.clone(left), A.clone(right));
  roots.set(doc, root);
  try { projectRecordDocument(type, doc); } catch { throw new InvalidMergedRecordError(); }
  return doc;
}

export function prepareRecordChange(type: RecordType, context: Uint8Array, edit: RecordEdit): RecordDocument {
  if (!isEdit(type, edit)) throw new Error('Invalid record edit');
  const doc = loadRecordDocument(type, context), view = projectRecordDocument(type, doc);
  if (edit.kind === 'restore' ? !view.deleted : view.deleted) throw new Error(view.deleted ? 'Record is deleted' : 'Record is live');
  const next = A.change(doc, draft => {
    if (edit.kind === 'patch') Object.assign(draft, stored(type, edit.fields));
    else draft.trashed = edit.kind === 'delete';
  });
  projectRecordDocument(type, next);
  return next;
}

/** Validates the document and returns a detached view; callers may mutate the result. */
export function projectRecordDocument<T extends RecordType>(type: T, doc: RecordDocument): RecordView<T> {
  let view = views.get(doc);
  if (!view) {
    view = computeView(type, doc);
    views.set(doc, view);
  }
  return structuredClone(view) as RecordView<T>;
}

function computeView(type: RecordType, doc: RecordDocument): RecordView {
  const kind = recordKinds[type];
  const documentSchema = v.pipe(v.looseObject({ trashed: v.boolean() }), v.check(value => {
    const { trashed: _, ...record } = value;
    return v.is(kind.schema, record);
  }));
  const validate = (value: unknown) => { if (!v.is(documentSchema, value)) throw new Error('Invalid record data'); };
  if (A.getMissingDeps(doc, []).length) throw new Error('Incomplete record document');
  const root = A.view(doc, [recordRoot(doc)]);
  const created = plainRecord(root);
  validate(created);
  if (root.trashed !== false) throw new Error('Invalid record creation');
  const current = plainRecord(doc);
  validate(current);
  for (const key of [...identityFields, ...kind.fixed]) {
    if (current[key] !== created[key] || Object.values(A.getConflicts(doc, key) ?? {}).some(value => plain(value) !== created[key])) {
      throw new Error('Invalid record identity');
    }
  }
  rejectNestedConflicts(doc);
  const conflicts: RecordView['conflicts'] = {};
  for (const key of Object.keys(kind.fields.entries)) {
    // An optional field nobody has written yet has no values to compare.
    if (!(key in current)) continue;
    const values = Object.values(A.getConflicts(doc, key) ?? { current: current[key] });
    const distinct = new Map<string, unknown>();
    for (const stored of values) {
      const value = plain(stored);
      validate({ ...current, [key]: value });
      const copy = structuredClone(value);
      distinct.set(canonicalJson(copy), copy);
    }
    if (distinct.size > 1) conflicts[key] = [...distinct].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, value]) => value);
  }
  const trashValues = Object.values(A.getConflicts(doc, 'trashed') ?? { current: doc.trashed });
  if (trashValues.some(value => typeof value !== 'boolean')) throw new Error('Invalid record lifecycle');
  const { trashed: _, ...record } = current;
  return { record: record as RecordView['record'], deleted: trashValues.some(value => value === true), conflicts, heads: A.getHeads(doc).sort() };
}

// Object values (such as a week pattern) are always written whole, so a conflict inside one is invalid.
// A read-only change callback exposes native proxies for losing map alternatives too.
function rejectNestedConflicts(doc: RecordDocument): void {
  A.change(A.clone(doc), draft => {
    for (const key of Object.keys(draft)) {
      for (const value of Object.values(A.getConflicts(draft, key) ?? { current: draft[key] })) {
        if (value === null || typeof value !== 'object' || A.isImmutableString(value)) continue;
        for (const component of Object.keys(value)) {
          const nested = A.getConflicts(value as A.Doc<Record<string, unknown>>, component);
          if (nested && Object.keys(nested).length > 1) throw new Error('Invalid nested record conflict');
        }
      }
    }
  });
}

// The record's values ready for its document, with its long text as single values.
function stored(type: RecordType, values: Record<string, unknown>): Record<string, unknown> {
  const { whole = [] } = recordKinds[type];
  return Object.fromEntries(Object.entries(structuredClone(values))
    .map(([key, value]) => [key, whole.includes(key) && typeof value === 'string' ? new A.ImmutableString(value) : value]));
}

const plain = (value: unknown) => A.isImmutableString(value) ? value.toString() : value;

/** The document's values as plain data. */
export function plainRecord(doc: RecordDocument): Record<string, unknown> {
  return Object.fromEntries(Object.entries(A.toJS(doc)).map(([key, value]) => [key, plain(value)]));
}

// Native root hashes distinguish unrelated creations without a second causal graph.
function recordRoot(doc: RecordDocument): string {
  const cached = roots.get(doc);
  if (cached) return cached;
  const found = A.getAllChanges(doc).map(A.decodeChange).filter(change => change.deps.length === 0);
  if (found.length !== 1) throw new Error('Invalid record root');
  roots.set(doc, found[0].hash);
  return found[0].hash;
}

function isEdit(type: RecordType, edit: RecordEdit): boolean {
  if (edit?.kind === 'delete' || edit?.kind === 'restore') return Object.keys(edit).length === 1;
  return edit?.kind === 'patch' && Object.keys(edit).length === 2 && edit.fields !== null && typeof edit.fields === 'object'
    && Object.keys(edit.fields).length > 0 && v.is(v.partial(recordKinds[type].fields), edit.fields);
}
