import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as authoring from '../../src/sync/taskAuthoring';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { createRequest, localIdentity } from './metadataFixtures';
import { create, lifecycle, patch, raw, time, uuid } from './fixtures';

const start = () => authoring.authorTaskOperation(authoring.createAuthoringState(localIdentity), createRequest(), time).state;
const capture = (state: authoring.AuthoringState, n: number, kind: 'delete' | 'restore') =>
  authoring.captureTaskLifecycle(state, uuid(n), 'task', kind);

test('lifecycle capture freezes the current frontier and checks command state', () => {
  const initial = start();
  assert.throws(() => capture(initial, 11, 'restore'), /invalid-request/);
  const request = capture(initial, 11, 'delete');
  assert.deepEqual(request.lifecycleBase, [uuid(10)]);
  assert.ok(Object.isFrozen(request.lifecycleBase));
  const deleted = authoring.authorTaskOperation(initial, request, time).state;
  assert.throws(() => capture(deleted, 12, 'delete'), /invalid-request/);
  const otherDelete = lifecycle(30, 'delete', [uuid(10)]);
  const both = authoring.receiveAuthoredOperation(deleted, raw(otherDelete), time);
  assert.deepEqual(capture(both, 12, 'restore').lifecycleBase, [uuid(11), uuid(30)]);
  assert.deepEqual(request.lifecycleBase, [uuid(10)]);
  assert.throws(() => capture(authoring.createAuthoringState(localIdentity), 11, 'delete'), /invalid-request/);
  const blocked = authoring.receiveAuthoredOperation(initial, raw(create(30)), time);
  assert.throws(() => capture(blocked, 11, 'delete'), /invalid-request/);
});

test('new local save after deletion rejects without changing the draft or allocator', () => {
  const initial = start();
  const draft = authoring.captureTaskPatch(initial, uuid(11), 'task', { title: 'Draft' });
  const original = JSON.stringify(draft);
  const deleted = authoring.receiveAuthoredOperation(initial, raw(lifecycle(30, 'delete', [uuid(10)])), time);
  const before = JSON.stringify(deleted);
  assert.throws(() => authoring.authorTaskOperation(deleted, draft, time), /task-deleted/);
  assert.equal(JSON.stringify(draft), original); assert.equal(JSON.stringify(deleted), before);
  assert.throws(() => authoring.captureTaskPatch(deleted, uuid(12), 'task', { title: 'New' }), /task-deleted/);
  const remote = patch(31, { title: 'Offline' }, [uuid(10)], uuid(10));
  const received = authoring.receiveAuthoredOperation(deleted, raw(remote), time);
  assert.equal(readTaskProjection(received.sync, 'task').deletedTask?.title, 'Offline');
});

test('committed patch and lifecycle receipts replay before current-state checks', () => {
  let state = start();
  const draft = authoring.captureTaskPatch(state, uuid(11), 'task', { title: 'Saved' });
  const saved = authoring.authorTaskOperation(state, draft, time); state = saved.state;
  const deletion = capture(state, 12, 'delete');
  const deleted = authoring.authorTaskOperation(state, deletion, time); state = deleted.state;
  assert.equal(authoring.authorTaskOperation(state, draft, time).raw, saved.raw);
  const restoration = capture(state, 13, 'restore');
  const restored = authoring.authorTaskOperation(state, restoration, time); state = restored.state;
  assert.equal(authoring.authorTaskOperation(state, deletion, time).raw, deleted.raw);
  const again = authoring.authorTaskOperation(state, capture(state, 14, 'delete'), time).state;
  assert.equal(authoring.authorTaskOperation(again, restoration, time).raw, restored.raw);
  assert.throws(() => authoring.authorTaskOperation(again, { ...restoration, lifecycleBase: [uuid(99)] }, time), /request-collision/);
  assert.equal(again.lastSeq, 5);
});

test('a captured restore never acknowledges a later deletion and snapshots retain lifecycle receipts', () => {
  let state = start();
  state = authoring.authorTaskOperation(state, capture(state, 11, 'delete'), time).state;
  const restore = capture(state, 12, 'restore');
  state = authoring.receiveAuthoredOperation(state, raw(lifecycle(30, 'delete', [uuid(10)])), time);
  const restored = authoring.authorTaskOperation(state, restore, time); state = restored.state;
  assert.equal(readTaskProjection(state.sync, 'task').task, null);
  assert.deepEqual(readTaskProjection(state.sync, 'task').lifecycle.headIds, [uuid(12), uuid(30)]);
  const snapshot = JSON.parse(JSON.stringify({ version: 1, completeHistory: true, state }));
  const restarted = authoring.restoreAuthoringState(snapshot, localIdentity);
  assert.deepEqual(restarted, state);
  assert.equal(authoring.authorTaskOperation(restarted, restore, time).raw, restored.raw);
  snapshot.state.lastSeq = 0; snapshot.state.lastClock = null;
  const recovered = authoring.recoverAuthoringState(snapshot, localIdentity);
  assert.equal(recovered.lastSeq, 3);
  assert.deepEqual(readTaskProjection(recovered.sync, 'task'), readTaskProjection(state.sync, 'task'));
});

test('patches after restoration acknowledge lifecycle heads without erasing unrelated conflicts', () => {
  let state = start();
  state = authoring.authorTaskOperation(state, capture(state, 11, 'delete'), time).state;
  state = authoring.authorTaskOperation(state, capture(state, 12, 'restore'), time).state;
  state = authoring.receiveAuthoredOperation(state, raw(patch(30, { title: 'Phone' }, [uuid(10)], uuid(10))), time);
  state = authoring.receiveAuthoredOperation(state, raw(patch(31, { title: 'Laptop' }, [uuid(10)], uuid(10))), time);
  const title = readTaskProjection(state.sync, 'task').fields.title;
  assert.equal(title?.conflicted, true);
  const draft = authoring.captureTaskPatch(state, uuid(13), 'task', { status: 'done' });
  assert.deepEqual(draft.lifecycleBase, [uuid(12)]);
  const edited = authoring.authorTaskOperation(state, draft, time);
  assert.equal(readTaskProjection(edited.state.sync, 'task').task?.status, 'done');
  assert.deepEqual(readTaskProjection(edited.state.sync, 'task').fields.title, title);
});
