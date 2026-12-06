import assert from 'node:assert/strict';
import test from 'node:test';
import * as A from '@automerge/automerge';
import { createTaskDocument, loadTaskDocument, mergeTaskDocuments as merge, projectTaskDocument as view, saveTaskDocument as bytes, type TaskDocument } from '../../src/shared/sync/taskDocument';
import { prepareTaskChange as change } from '../../src/shared/sync/taskMutation';
import { deadlineA, deadlineB, task } from './taskDocumentFixtures';

const title = (doc: TaskDocument, value: string) => change(bytes(doc), { kind: 'patch', fields: { title: value } });
const trash = (doc: TaskDocument) => change(bytes(doc), { kind: 'delete' });
const restore = (doc: TaskDocument) => change(bytes(doc), { kind: 'restore' });

test('an outdated view preserves unseen alternatives and unrelated edits do not resolve them', () => {
  const root = createTaskDocument(task);
  const first = title(root, 'Phone');
  const second = title(root, 'Laptop');
  const conflict = merge(first, second);
  const unrelated = change(bytes(conflict), { kind: 'patch', fields: { status: 'done' } });
  assert.deepEqual(view(unrelated).conflicts.title, ['Laptop', 'Phone']);
  const resolved = title(unrelated, view(unrelated).record.title);
  assert.deepEqual(view(resolved).conflicts, {});
  const unseen = title(root, 'Tablet');
  assert.equal(view(merge(resolved, unseen)).conflicts.title?.length, 2);
  assert.deepEqual(view(merge(resolved, first)).conflicts, {});
});

test('captured edits stay detached from the caller and assign complete deadlines', () => {
  const root = createTaskDocument(task);
  const fields = { title: 'New', deadline: { ...deadlineA } };
  const edited = change(bytes(root), { kind: 'patch', fields });
  fields.title = 'mutated';
  fields.deadline.enteredDate = '2000-01-01';
  const other = change(bytes(root), { kind: 'patch', fields: { deadline: deadlineB } });
  const merged = merge(edited, other);
  assert.equal(view(merged).record.title, 'New');
  assert.deepEqual(new Set(view(merged).conflicts.deadline), new Set([deadlineA, deadlineB]));
});

test('deletion quietly retains late edits and unresolved fields through restoration', () => {
  const root = createTaskDocument(task);
  const a = title(root, 'Phone');
  const b = title(root, 'Laptop');
  const deleted = trash(a);
  for (const merged of [merge(deleted, b), merge(b, deleted)]) {
    assert.equal(view(merged).deleted, true);
    assert.deepEqual(view(merged).conflicts.title, ['Laptop', 'Phone']);
    const recovered = restore(merged);
    assert.equal(view(recovered).deleted, false);
    assert.equal(view(recovered).record.id, 'task-a');
    assert.deepEqual(view(recovered).conflicts.title, ['Laptop', 'Phone']);
    assert.deepEqual(view(merge(recovered, root)), view(recovered));
  }
});

test('an unseen deletion wins until a restore acknowledges every active deletion', () => {
  const root = createTaskDocument(task);
  const a = trash(root), b = trash(root);
  const restoredA = restore(a);
  const partial = merge(restoredA, b);
  assert.equal(view(partial).deleted, true);
  const complete = restore(partial);
  assert.equal(view(complete).deleted, false);
  assert.equal(view(merge(complete, a)).deleted, false);
  assert.equal(view(merge(restoredA, restore(b))).deleted, false);
  assert.equal(view(trash(complete)).deleted, true);
});

test('restore writes false even when the native displayed trash value is already false', () => {
  const root = createTaskDocument(task);
  const deleted = A.change(A.clone(root, 'aa'), d => { d.trashed = true; });
  const restored = A.change(A.clone(deleted, 'ff'), d => { d.trashed = false; });
  const unseen = A.change(A.clone(root, 'bb'), d => { d.trashed = true; });
  const partial = merge(restored, unseen);
  assert.equal(partial.trashed, false);
  assert.equal(view(partial).deleted, true);
  assert.equal(view(restore(partial)).deleted, false);
});

test('command validation rejects known-deleted patches and malformed/unknown edits', () => {
  const root = createTaskDocument(task), deleted = trash(root);
  assert.throws(() => title(deleted, 'Draft'), /deleted/i);
  assert.throws(() => trash(deleted), /deleted/i);
  assert.throws(() => restore(root), /live/i);
  for (const edit of [
    { kind: 'patch', fields: {} }, { kind: 'patch', fields: { trashed: false } },
    { kind: 'patch', fields: { title: '' } }, { kind: 'patch', fields: { status: 'wrong' } },
    { kind: 'patch', fields: { deadline: { ...deadlineA, instant: deadlineB.instant } } },
    { kind: 'delete', fields: {} }, { kind: 'unknown' }, { kind: 'restore', extra: true }, null,
  ]) assert.throws(() => change(bytes(root), edit as never));
  assert.equal(view(deleted).deleted, true);
  assert.equal(view(root).record.title, 'Read chapter');
});

function permutations<T>(values: T[]): T[][] {
  return values.length ? values.flatMap((v, i) => permutations(values.filter((_, n) => n !== i)).map(tail => [v, ...tail])) : [[]];
}

test('all 24 reordered/duplicate snapshot deliveries converge after deletion and partial restore', () => {
  const root = createTaskDocument(task);
  const a = title(root, 'A'), b = title(root, 'B');
  const deleted = trash(a), restored = restore(deleted), unseen = trash(b);
  for (const order of permutations([a, b, restored, unseen])) {
    let doc = root;
    for (const incoming of order) doc = loadTaskDocument(bytes(merge(merge(doc, incoming), incoming)));
    assert.equal(view(doc).deleted, true);
    assert.deepEqual(view(doc).conflicts.title, ['A', 'B']);
    assert.equal(view(restore(doc)).deleted, false);
  }
});

test('seeded offline three-replica schedules converge through edits, lifecycle changes and restart', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let n = seed;
    const next = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0);
    const root = createTaskDocument(task), replicas = [root, root, root];
    for (let step = 0; step < 24; step++) {
      const i = next() % 3, action = next() % 4, doc = replicas[i];
      replicas[i] = action === 0 ? merge(doc, replicas[(i + 1) % 3])
        : view(doc).deleted ? restore(doc)
        : action === 1 ? trash(doc) : title(doc, `seed-${seed}-step-${step}`);
      replicas[i] = loadTaskDocument(bytes(replicas[i]));
    }
    const expected = view(merge(merge(replicas[0], replicas[1]), replicas[2]));
    for (const order of permutations(replicas)) {
      const final = view(merge(merge(order[0], order[1]), order[2]));
      assert.deepEqual(final, expected, `seed ${seed}`);
    }
  }
});
