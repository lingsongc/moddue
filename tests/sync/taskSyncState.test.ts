import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline } from '../../src/features/tasks/domain/task';
import { createTaskSyncState, readTaskProjection, receiveTaskOperation } from '../../src/sync/taskSyncState';
import { create, patch, raw, scope, uuid, values } from './fixtures';

const receive = (...operations: unknown[]) => operations.reduce<ReturnType<typeof createTaskSyncState>>(
  (state, operation) => receiveTaskOperation(state, raw(operation)), createTaskSyncState(scope));

test('exact semantic replay is a no-op even with reordered bases and keys', () => {
  const operation = patch(4, { title: 'Chosen' }, [uuid(3), uuid(2)]);
  const state = receive(create(), patch(2, { title: 'A' }), patch(3, { title: 'B' }), operation);
  const reordered = Object.fromEntries(Object.entries(operation).reverse());
  reordered.fields = { title: { bases: [uuid(2), uuid(3)], value: 'Chosen' } };
  assert.equal(receiveTaskOperation(state, raw(reordered)), state);
  assert.equal(state.operations.length, 4);
});

test('an ID collision blocks all variants and descendants identically in both orders', () => {
  const a = patch(2, { title: 'A' }); const b = patch(2, { title: 'B' });
  const child = patch(3, { title: 'Child' }, [uuid(2)]);
  const independent = create(5, { ...values, title: 'Other' }, 'other');
  const first = receive(create(), a, child, independent, b);
  const second = receive(b, independent, child, a, create());
  assert.deepEqual(readTaskProjection(first, 'task'), readTaskProjection(second, 'task'));
  const result = readTaskProjection(first, 'task');
  assert.equal(result.task?.title, 'Tutorial');
  assert.equal(result.isTrusted, false);
  assert.deepEqual(result.blockedIds, [uuid(2), uuid(3)]);
  assert.deepEqual(first.collisionIds, [uuid(2)]);
  assert.equal(first.operations.length, 5);
  assert.equal(readTaskProjection(first, 'other').isTrusted, true);
});

test('late wrong-field and wrong-entity references block the same descendants in either order', () => {
  for (const base of [patch(2, { status: 'done' }), create(2, values, 'other')]) {
    const bad = patch(3, { title: 'Bad' }, [uuid(2)]);
    const child = patch(4, { title: 'Child' }, [uuid(3)]);
    const a = readTaskProjection(receive(create(), bad, child, base), 'task');
    const b = readTaskProjection(receive(base, child, bad, create()), 'task');
    assert.deepEqual(a, b);
    assert.deepEqual(a.blockedIds, [uuid(3), uuid(4)]);
    assert.equal(a.task?.title, 'Tutorial');
  }
});

test('a known wrong-stream dependency is blocked, never applied to the active dataset', () => {
  const foreign = { ...create(2), appDataId: 'other-dataset' };
  const child = patch(3, { title: 'Wrong' }, [uuid(2)]);
  for (const operations of [[create(), child, foreign], [foreign, child, create()]]) {
    const state = receive(...operations);
    assert.equal(state.foreign.length, 1);
    assert.deepEqual(readTaskProjection(state, 'task').blockedIds, [uuid(3)]);
    assert.equal(readTaskProjection(state, 'task').task?.title, 'Tutorial');
  }
});

test('a late causal cycle blocks its members and descendants in every tested arrival order', () => {
  const a = patch(2, { title: 'A' }, [uuid(3)]); const b = patch(3, { title: 'B' }, [uuid(2)]);
  const child = patch(4, { title: 'Child' }, [uuid(2)]);
  const first = readTaskProjection(receive(create(), a, child, b), 'task');
  const second = readTaskProjection(receive(child, b, create(), a), 'task');
  assert.deepEqual(first, second);
  assert.deepEqual(first.blockedIds, [uuid(2), uuid(3), uuid(4)]);
  assert.deepEqual(first.pendingIds, []);
  assert.equal(first.task?.title, 'Tutorial');
});

test('unknown and malformed input retains raw diagnostics without applying payload fields', () => {
  const unknown = '  ' + raw({ ...create(2), schemaVersion: 7 });
  const invalid = raw({ ...patch(3, { title: 'Bad' }), surprise: true });
  const initial = receive(create());
  const state = receiveTaskOperation(receiveTaskOperation(initial, unknown), invalid);
  assert.equal(state.unsupported[0].raw, unknown);
  assert.equal(state.invalid[0].raw, invalid);
  assert.equal(state.invalid[0].reason, 'invalid-envelope');
  assert.deepEqual(readTaskProjection(state, 'task'), readTaskProjection(initial, 'task'));
});

test('input mutations, returned-view mutations and future receives cannot change old snapshots', () => {
  const suppliedScope = { ...scope };
  const empty = createTaskSyncState(suppliedScope);
  suppliedScope.appDataId = 'mutated';
  const deadline = createDeadline('2026-11-23', '23:59', 'Asia/Singapore');
  const operation = create(1, { ...values, deadline });
  const first = receiveTaskOperation(empty, raw(operation));
  operation.fields.title!.value = 'Mutated fixture';
  operation.fields.deadline!.value!.enteredDate = '2000-01-01';
  (operation.fields.deadline!.bases as string[]).push(uuid(99));
  const projection = readTaskProjection(first, 'task');
  projection.task!.title = 'Mutated result';
  projection.task!.deadline!.enteredTime = '00:00';
  projection.fields.deadline!.value!.instant = '2000-01-01T00:00:00Z';
  (projection.fields.title!.headIds as string[]).push(uuid(99));
  const next = receiveTaskOperation(first, raw(patch(2, { title: 'New' })));
  assert.equal(readTaskProjection(first, 'task').task?.title, 'Tutorial');
  assert.deepEqual(readTaskProjection(first, 'task').task?.deadline, deadline);
  assert.deepEqual(first.operations[0].fields.deadline?.bases, []);
  assert.equal(readTaskProjection(next, 'task').task?.title, 'New');
  assert.equal(empty.operations.length, 0);
  assert.equal(first.scope.appDataId, 'dataset');
  assert.throws(() => { first.operations[0].fields.title!.value = 'Mutating state'; }, TypeError);
  assert.throws(() => { first.operations[0].fields.deadline!.value!.enteredTime = '00:00'; }, TypeError);
});
