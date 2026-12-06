import assert from 'node:assert/strict';
import test from 'node:test';
import * as A from '@automerge/automerge';
import {
  createTaskDocument, loadTaskDocument, mergeTaskDocuments, projectTaskDocument, saveTaskDocument,
} from '../../src/shared/sync/taskDocument';
import { deadlineA, deadlineB, task } from './taskDocumentFixtures';

test('native save/load retains task values and heads, with detached projections', () => {
  const doc = createTaskDocument(task);
  const view = projectTaskDocument(loadTaskDocument(saveTaskDocument(doc)));
  assert.deepEqual(view.record, task);
  assert.deepEqual(view.heads, A.getHeads(doc).sort());
  assert.equal(view.deleted, false);
  assert.deepEqual(view.conflicts, {});
  view.record.title = 'caller changed projection';
  assert.equal(projectTaskDocument(doc).record.title, 'Read chapter');
});

test('independent loaded writers merge different fields without actor collisions', () => {
  const bytes = saveTaskDocument(createTaskDocument(task));
  const a = A.change(loadTaskDocument(bytes), d => { d.title = 'Phone'; });
  const b = A.change(loadTaskDocument(bytes), d => { d.status = 'done'; });
  assert.notEqual(A.getActorId(a), A.getActorId(b));
  const ab = projectTaskDocument(mergeTaskDocuments(a, b));
  assert.equal(ab.record.title, 'Phone');
  assert.equal(ab.record.status, 'done');
  assert.deepEqual(ab.conflicts, {});
  assert.deepEqual(projectTaskDocument(mergeTaskDocuments(b, a)), ab);
  assert.deepEqual(projectTaskDocument(mergeTaskDocuments(mergeTaskDocuments(a, b), a)), ab);
});

test('native winners ignore wall timestamps while preserving distinct whole deadlines', () => {
  const doc = createTaskDocument(task);
  const a = A.change(A.clone(doc), { time: 9999999999 }, d => { d.deadline = deadlineA; });
  const b = A.change(A.clone(doc), { time: 1 }, d => { d.deadline = deadlineB; });
  const merged = mergeTaskDocuments(a, b);
  const view = projectTaskDocument(merged);
  assert.deepEqual(view.record.deadline, A.toJS(merged).deadline);
  assert.deepEqual(new Set(view.conflicts.deadline), new Set([deadlineA, deadlineB]));
  assert.deepEqual(projectTaskDocument(mergeTaskDocuments(b, a)), view);
});

test('equal semantic assignments are quiet but retain native history', () => {
  const doc = createTaskDocument(task);
  const a = A.change(A.clone(doc), d => { d.title = 'Same'; d.deadline = deadlineA; });
  const b = A.change(A.clone(doc), d => { d.title = 'Same'; d.deadline = deadlineA; });
  const merged = mergeTaskDocuments(a, b);
  assert.equal(A.getHeads(merged).length, 2);
  assert.deepEqual(projectTaskDocument(merged).conflicts, {});
});

test('invalid losing alternatives and malformed native state are rejected', () => {
  const doc = createTaskDocument(task);
  const good = A.change(A.clone(doc), d => { d.title = 'Valid'; });
  const bad = A.change(A.clone(doc), d => { d.title = ''; });
  assert.throws(() => loadTaskDocument(A.save(A.merge(A.clone(good), A.clone(bad)))), /invalid/i);
  for (const fields of [
    { status: 'wrong' },
    { deadline: { ...deadlineA, instant: deadlineB.instant } },
  ]) {
    const malformed = A.change(A.clone(doc), d => { Object.assign(d, fields); });
    assert.throws(() => loadTaskDocument(A.save(malformed)), /invalid/i);
  }
  assert.throws(() => loadTaskDocument(new Uint8Array([0, 1, 2])));
  assert.throws(() => createTaskDocument({ ...task, title: ' ' }), /invalid/i);
});

test('identity changes, unsupported fields/versions and unrelated roots are rejected', () => {
  const doc = createTaskDocument(task);
  assert.throws(() => mergeTaskDocuments(doc, createTaskDocument(task)), /root/i);
  for (const field of ['id', 'appDataId', 'schemaVersion']) {
    const changed = A.change(A.clone(doc), d => { Object.assign(d, { [field]: field === 'schemaVersion' ? 2 : 'other' }); });
    assert.throws(() => loadTaskDocument(A.save(changed)), /invalid|identity/i);
  }
  const extra = A.change(A.clone(doc), d => { Object.assign(d, { surprise: true }); });
  assert.throws(() => loadTaskDocument(A.save(extra)), /invalid/i);
  const deleted = A.change(A.clone(doc), d => { delete (d as Partial<typeof d>).title; });
  assert.throws(() => loadTaskDocument(A.save(deleted)), /invalid/i);
});

test('hidden nested deadline alternatives are rejected even when their displayed winner is valid', () => {
  const root = createTaskDocument({ ...task, deadline: deadlineA });
  const invalid = A.change(A.clone(root, 'aa'), d => { d.deadline!.instant = 'invalid'; });
  const valid = A.change(A.clone(root, 'ff'), d => { d.deadline!.instant = deadlineA.instant; });
  const malformed = A.merge(invalid, valid);
  assert.equal(malformed.deadline!.instant, deadlineA.instant);
  assert.equal(Object.keys(A.getConflicts(malformed.deadline!, 'instant')!).length, 2);
  assert.throws(() => loadTaskDocument(A.save(malformed)), /deadline|invalid/i);
});
