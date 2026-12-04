import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline } from '../../src/features/tasks/domain/task';
import { projectTask } from '../../src/sync/taskProjection';
import { createTaskSyncState, readTaskProjection, receiveTaskOperation } from '../../src/sync/taskSyncState';
import type { TaskOperation } from '../../src/sync/taskOperation';
import { create, identity, lifecycle, patch, raw, scope, uuid } from './fixtures';

const project = (...ops: TaskOperation[]) => projectTask(ops, identity);
const c = create(), d1 = lifecycle(2, 'delete'), d2 = lifecycle(3, 'delete');
const r1 = lifecycle(4, 'restore', [d1.opId]);

test('a restore acknowledges only its own deletions, regardless of its clock', () => {
  const deleted = project(c, d1, d2, r1);
  assert.equal(deleted.task, null);
  assert.equal(deleted.deletedTask?.title, 'Tutorial');
  assert.deepEqual(deleted.lifecycle, { state: 'deleted', headIds: [d2.opId, r1.opId] });
  const all = lifecycle(5, 'restore', [d2.opId, r1.opId]);
  const live = project(c, d1, d2, r1, all);
  assert.equal(live.task?.id, 'task'); assert.equal(live.deletedTask, null);
  assert.deepEqual(live.lifecycle, { state: 'live', headIds: [all.opId] });
});

test('deletion quietly retains merged values and whole deadlines through restoration', () => {
  const deadline = createDeadline('2026-12-10', '23:59', 'Asia/Singapore');
  const title = patch(6, { title: 'Edited offline' });
  const due = patch(7, { deadline, status: 'done' });
  const deleted = project(c, title, d1, due);
  assert.equal(deleted.task, null);
  assert.equal(deleted.deletedTask?.title, 'Edited offline');
  assert.equal(deleted.deletedTask?.status, 'done');
  assert.deepEqual(deleted.deletedTask?.deadline, deadline);
  assert.deepEqual(project(c, d1, due, title, r1).task, deleted.deletedTask);
  assert.equal(deleted.isTrusted, true);
});

test('concurrent restores keep one task and a later delete hides it again', () => {
  const r2 = lifecycle(5, 'restore', [d1.opId]);
  const live = project(c, d1, r1, r2);
  assert.equal(live.task?.id, 'task'); assert.equal(live.deletedTask, null);
  assert.deepEqual(live.lifecycle.headIds, [r1.opId, r2.opId]);
  const again = lifecycle(6, 'delete', [r1.opId, r2.opId]);
  assert.equal(project(c, d1, r1, r2, again).lifecycle.state, 'deleted');
});

test('restoration keeps conflicts and late ancestors never revive resolved alternatives', () => {
  const a = patch(6, { title: 'Phone' }), b = patch(7, { title: 'Laptop' });
  const restored = project(c, a, d1, r1, b);
  assert.equal(restored.task?.title, 'Laptop');
  assert.deepEqual(restored.fields.title?.alternatives, ['Phone']);
  const resolution = patch(8, { title: 'Chosen' }, [a.opId, b.opId]);
  const resolved = project(c, resolution, d1, r1, b, a);
  assert.equal(resolved.task?.title, 'Chosen');
  assert.deepEqual(resolved.fields.title?.headIds, [resolution.opId]);
  assert.equal(resolved.fields.title?.conflicted, false);
  const after = { ...patch(9, { status: 'done' }), lifecycleBase: [r1.opId] };
  assert.equal(project(c, d1, r1, after).task?.status, 'done');
});

test('missing lifecycle ancestors are pending and cannot expose a restoration', () => {
  const incomplete = project(c, r1);
  assert.deepEqual(incomplete.pendingIds, [r1.opId]);
  assert.equal(incomplete.lifecycle.state, 'live');
  assert.equal(incomplete.isTrusted, false);
  const beforeCreate = project(r1, d1);
  assert.equal(beforeCreate.task, null); assert.equal(beforeCreate.deletedTask, null);
  assert.equal(beforeCreate.lifecycle.state, 'missing');
  assert.equal(project(c, d1, r1).isTrusted, true);
});

test('invalid lifecycle command states and non-frontier bases are blocked', () => {
  const cases = [
    lifecycle(6, 'restore', [c.opId]),
    lifecycle(6, 'delete', [d1.opId]),
    { ...patch(6, { title: 'Invalid' }), lifecycleBase: [d1.opId] },
    lifecycle(6, 'restore', [c.opId, d1.opId]),
    { ...patch(6, { title: 'Invalid' }), lifecycleBase: [patch(7, { status: 'done' }).opId] },
  ];
  for (const op of cases) {
    const view = project(c, d1, patch(7, { status: 'done' }), op);
    assert.ok(view.blockedIds.includes(op.opId), op.kind);
    assert.equal(view.task, null); assert.equal(view.isTrusted, false);
  }
});

test('field dependencies cannot hide a restore or combine incompatible lifecycle branches', () => {
  const after = { ...patch(6, { title: 'After restore' }), lifecycleBase: [r1.opId] };
  const inconsistent = patch(7, { title: 'Impossible' }, [after.opId]);
  const view = project(c, d1, r1, after, inconsistent);
  assert.deepEqual(view.blockedIds, [inconsistent.opId]);
  assert.equal(view.task?.title, 'After restore');
});

test('wrong scope, entity, field or create root blocks lifecycle dependants', () => {
  for (const foreign of [
    { ...d1, entityId: 'other' }, { ...d1, appDataId: 'other' }, { ...d1, generation: 2 },
  ]) assert.ok(project(c, foreign, r1).blockedIds.includes(r1.opId));
  const wrongField = { ...patch(6, { title: 'Bad' }, [uuid(7)]), lifecycleBase: [r1.opId] };
  assert.ok(project(c, d1, r1, patch(7, { status: 'done' }), wrongField).blockedIds.includes(uuid(6)));
  assert.equal(project(c, create(9), d1, r1).isTrusted, false);
});

test('combined field and lifecycle cycles block every descendant', () => {
  const cyclicPatch = { ...patch(6, { title: 'Cycle' }, [uuid(7)]), lifecycleBase: [r1.opId] };
  const ancestor = { ...patch(7, { title: 'Cycle' }, [uuid(6)]), lifecycleBase: [r1.opId] };
  const descendant = patch(8, { title: 'Child' }, [uuid(6)]);
  const view = project(c, d1, r1, cyclicPatch, ancestor, descendant);
  assert.deepEqual(view.blockedIds, [uuid(6), uuid(7), uuid(8)]);
});

test('late invalid ancestry and lifecycle identity collisions recompute consistently', () => {
  const badDelete = lifecycle(6, 'delete', [uuid(7)]);
  const restore = lifecycle(8, 'restore', [badDelete.opId]);
  let state = createTaskSyncState(scope);
  for (const op of [c, d1, badDelete, restore]) state = receiveTaskOperation(state, raw(op));
  assert.equal(readTaskProjection(state, 'task').task, null);
  state = receiveTaskOperation(state, raw(patch(7, { title: 'Not lifecycle' })));
  assert.deepEqual(readTaskProjection(state, 'task').blockedIds, [uuid(6), uuid(8)]);
  const collision = { ...d1, lifecycleBase: [uuid(9)] };
  const a = project(c, d1, r1, collision), b = project(collision, r1, d1, c);
  assert.deepEqual(a, b);
  assert.deepEqual(a.blockedIds, [d1.opId, r1.opId]);
});
