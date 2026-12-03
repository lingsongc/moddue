import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline } from '../../src/features/tasks/domain/task';
import { projectTask } from '../../src/sync/taskProjection';
import { create, device, identity, patch, time, uuid, values } from './fixtures';

test('a complete create projects exactly the task values', () => {
  const result = projectTask([create()], identity);
  assert.deepEqual(result.task, { schemaVersion: 1, id: 'task', appDataId: 'dataset', ...values });
  assert.equal(result.isTrusted, true);
  assert.deepEqual(result.fields.title?.headIds, [uuid(1)]);
});

test('causal succession supersedes ancestors even when a fixture clock is behind', () => {
  const later = { ...patch(2, { title: 'Later' }), clock: `2000-01-01T00:00:00.000Z/0/${device}` };
  const result = projectTask([later, create()], identity);
  assert.equal(result.task?.title, 'Later');
  assert.deepEqual(result.fields.title?.headIds, [uuid(2)]);
  assert.equal(result.fields.title?.conflicted, false);
});

test('independent fields combine while concurrent title values retain one alternative', () => {
  const result = projectTask([create(), patch(2, { title: 'Phone', status: 'done' }), patch(3, { title: 'Laptop' })], identity);
  assert.equal(result.task?.title, 'Laptop');
  assert.equal(result.task?.status, 'done');
  assert.deepEqual(result.fields.title?.headIds, [uuid(2), uuid(3)]);
  assert.deepEqual(result.fields.title?.alternatives, ['Phone']);
  assert.equal(result.fields.title?.conflicted, true);
  assert.equal(result.isTrusted, true);
});

test('equal values keep both causal heads quietly and a subsequent edit supersedes both', () => {
  const operations = [create(), patch(2, { title: 'Same' }), patch(3, { title: 'Same' })];
  const concurrent = projectTask(operations, identity);
  assert.equal(concurrent.fields.title?.conflicted, false);
  assert.deepEqual(concurrent.fields.title?.alternatives, []);
  assert.deepEqual(concurrent.fields.title?.headIds, [uuid(2), uuid(3)]);
  const resolved = projectTask([...operations, patch(4, { title: 'Chosen' }, [uuid(2), uuid(3)])], identity);
  assert.equal(resolved.task?.title, 'Chosen');
  assert.deepEqual(resolved.fields.title?.headIds, [uuid(4)]);
});

test('deadlines remain complete atomic values during independent and competing edits', () => {
  const phone = createDeadline('2026-11-23', '23:59', 'Asia/Singapore');
  const laptop = createDeadline('2026-11-24', '00:30', 'America/New_York');
  const result = projectTask([create(), patch(2, { deadline: phone }), patch(3, { deadline: laptop }), patch(4, { status: 'done' })], identity);
  assert.deepEqual(result.task?.deadline, laptop);
  assert.deepEqual(result.fields.deadline?.alternatives, [phone]);
  assert.equal(result.task?.status, 'done');
});

test('an unrelated task does not change this task projection', () => {
  assert.deepEqual(projectTask([create(), create(2, { ...values, title: 'Other' }, 'other')], identity), projectTask([create()], identity));
});

test('patch before create stays pending and cannot invent a complete task', () => {
  const result = projectTask([patch(2, { title: 'Waiting' })], identity);
  assert.equal(result.task, null);
  assert.equal(result.isTrusted, false);
  assert.deepEqual(result.pendingIds, [uuid(2)]);
  assert.equal(projectTask([patch(2, { title: 'Waiting' }), create()], identity).task?.title, 'Waiting');
});

test('a missing intermediate is pending and all six completed permutations converge to its descendant', () => {
  const a = create(); const b = patch(2, { title: 'Middle' }); const c = patch(3, { title: 'Final' }, [uuid(2)]);
  const incomplete = projectTask([a, c], identity);
  assert.equal(incomplete.isTrusted, false);
  assert.deepEqual(incomplete.pendingIds, [uuid(3)]);
  for (const input of [[a,b,c], [a,c,b], [b,a,c], [b,c,a], [c,a,b], [c,b,a]]) {
    const result = projectTask(input, identity);
    assert.equal(result.task?.title, 'Final');
    assert.deepEqual(result.fields.title?.headIds, [uuid(3)]);
    assert.deepEqual(result.pendingIds, []);
  }
});

test('a wrong-field base blocks the whole patch rather than applying its valid fields', () => {
  const result = projectTask([create(), patch(2, { status: 'done' }), patch(3, { title: 'Bad', category: 'quiz' }, [uuid(2)])], identity);
  assert.equal(result.task?.title, 'Tutorial');
  assert.equal(result.task?.category, 'assignment');
  assert.equal(result.task?.status, 'done');
  assert.deepEqual(result.blockedIds, [uuid(3)]);
  assert.equal(result.isTrusted, false);
});

test('multiple creates block a reused task identity rather than choosing by clock', () => {
  const result = projectTask([create(), create(2, { ...values, title: 'Collision' }), patch(3, { title: 'Child' })], identity);
  assert.equal(result.task, null);
  assert.deepEqual(result.blockedIds, [uuid(1), uuid(2), uuid(3)]);
});

test('clock ties between independent heads have a stable operation-ID fallback', () => {
  const a = { ...patch(2, { title: 'A' }), clock: `${time}/0/${device}` };
  const b = { ...patch(3, { title: 'B' }), clock: a.clock };
  for (const input of [[create(), a, b], [b, a, create()]]) assert.equal(projectTask(input, identity).task?.title, 'B');
});
