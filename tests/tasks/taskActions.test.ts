import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EditableTask, TaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import type { EditableEvent, EventRepository } from '../../src/shared/features/events/data-access/eventRepository';
import { createTaskActions, type EntryRef, type TaskOutcome } from '../../src/shared/features/entries/taskActions';

const task = (id: string): EditableTask => ({ createdAt: 0, deleted: false, context: new Uint8Array([1]), record: {
  schemaVersion: 1, appDataId: 'data', id, title: id, moduleId: null, category: 'assignment', status: 'pending', deadline: null } });

const event = (id: string): EditableEvent => ({ createdAt: 0, deleted: false, context: new Uint8Array([2]), record: {
  schemaVersion: 1, appDataId: 'data', id, title: id, moduleId: null, when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' } } });
const taskRef = (id: string): EntryRef => ({ kind: 'task', id });
const eventRef = (id: string): EntryRef => ({ kind: 'event', id });

// Repositories holding tasks a and b and event a, whose next calls can be made to fail or wait.
function setup() {
  const calls: { name: string; args: unknown[] }[] = [];
  const outcomes: TaskOutcome[] = [];
  const failing = new Set<string>();
  const saved = new Map([['a', task('a')], ['b', task('b')]]);
  let held: Promise<void> | null = null;
  const call = async <T>(name: string, args: unknown[], result: T): Promise<T> => {
    calls.push({ name, args });
    await held;
    if (failing.has(name)) throw new Error(`${name} failed`);
    return result;
  };
  const repository: Pick<TaskRepository, 'load' | 'change' | 'restore'> = {
    load: id => call('load', [id], saved.get(id) ?? null),
    change: (item, edit, requestId) => call('change', [item, edit, requestId], item.record),
    restore: id => call('restore', [id], task(id).record),
  };
  const eventRepository: Pick<EventRepository, 'load' | 'change' | 'restore'> = {
    load: id => call('load event', [id], id === 'a' ? event('a') : null),
    change: (item, edit, requestId) => call('change event', [item, edit, requestId], item.record),
    restore: id => call('restore event', [id], event(id).record),
  };
  const actions = createTaskActions({ task: repository, event: eventRepository }, outcome => { outcomes.push(outcome); });
  const named = (name: string) => calls.filter(item => item.name === name);
  const hold = () => {
    let release!: () => void;
    held = new Promise(resolve => { release = () => { held = null; resolve(); }; });
    return release;
  };
  return { actions, calls, named, outcomes, failing, hold };
}

test('deleting then restoring calls restore with the deleted ID', async () => {
  const { actions, named, outcomes } = setup();
  await actions.act(taskRef('a'), 'delete');
  assert.equal(await actions.restore(taskRef('a')), true);
  assert.deepEqual(named('restore').map(item => item.args), [['a']]);
  assert.deepEqual(outcomes, [{ kind: 'deleted', entry: taskRef('a') }, { kind: 'restored', entry: taskRef('a') }]);
});

test('restoring an earlier deletion restores that entry, not the latest', async () => {
  const { actions, named } = setup();
  await actions.act(taskRef('a'), 'delete');
  await actions.act(taskRef('b'), 'delete');
  assert.equal(await actions.restore(taskRef('a')), true);
  assert.deepEqual(named('restore').map(item => item.args), [['a']]);
});

test('a restore reports that it failed, and can be tried again', async () => {
  const { actions, failing, outcomes } = setup();
  failing.add('restore');
  assert.equal(await actions.restore(taskRef('a')), false);
  assert.equal(actions.getState().busy, false);
  assert.deepEqual(outcomes, []);
  failing.clear();
  assert.equal(await actions.restore(taskRef('a')), true);
});

test('a restore asked for while another action is running waits its turn instead of failing', async () => {
  const { actions, named, hold } = setup();
  const release = hold();
  const first = actions.act(taskRef('b'), { moveTo: 'done' });
  const restores = [actions.restore(taskRef('a')), actions.restore(taskRef('b'))];
  assert.equal(named('restore').length, 0);
  release();
  await first;
  assert.deepEqual(await Promise.all(restores), [true, true]);
  assert.deepEqual(named('restore').map(item => item.args), [['a'], ['b']]);
  assert.equal(actions.getState().busy, false);
});

test('a late save for one task leaves another task’s editor open', async () => {
  const { actions } = setup();
  await actions.act(taskRef('a'), 'edit');
  const first = actions.getState().editing!;
  actions.cancelEdit();
  await actions.act(taskRef('b'), 'edit');
  actions.editSaved(first);
  assert.equal(actions.getState().editing?.item.record.id, 'b');
  actions.editSaved(actions.getState().editing!);
  assert.equal(actions.getState().editing, null);
});

test('only one action runs at a time', async () => {
  const { actions, named, hold } = setup();
  const release = hold();
  const first = actions.act(taskRef('a'), { moveTo: 'done' });
  assert.equal(actions.getState().busy, true);
  await actions.act(taskRef('b'), 'delete');
  release();
  await first;
  assert.equal(actions.getState().busy, false);
  assert.deepEqual(named('change').map(item => (item.args[0] as EditableTask).record.id), ['a']);
});

test('retrying a failed change reuses its request ID and context', async () => {
  const { actions, named, failing } = setup();
  failing.add('change');
  await actions.act(taskRef('a'), { moveTo: 'done' });
  failing.clear();
  actions.getState().failure!.retry();
  await new Promise(resolve => setTimeout(resolve, 0));
  const [first, second] = named('change');
  assert.deepEqual(second.args, first.args);
  assert.deepEqual(first.args[1], { kind: 'patch', fields: { status: 'done' } });
  assert.equal(actions.getState().failure, null);
});

test('acting on a task that is gone offers retry', async () => {
  const { actions, named, outcomes } = setup();
  await actions.act(taskRef('missing'), 'delete');
  assert.ok(actions.getState().failure);
  assert.equal(actions.getState().busy, false);
  assert.equal(named('change').length, 0);
  assert.deepEqual(outcomes, []);
  actions.clearFailure();
  assert.equal(actions.getState().failure, null);
});

test('editing from details uses the version on screen', async () => {
  const { actions, named } = setup();
  const displayed = { kind: 'task' as const, item: task('a') };
  await actions.act(taskRef('a'), 'edit', displayed);
  assert.equal(actions.getState().editing, displayed);
  assert.equal(named('load').length, 0);
});

test('listeners hear every state change until they unsubscribe', async () => {
  const { actions } = setup();
  let heard = 0;
  const unsubscribe = actions.subscribe(() => { heard += 1; });
  await actions.act(taskRef('a'), 'edit');
  assert.ok(heard > 0);
  unsubscribe();
  const before = heard;
  actions.cancelEdit();
  assert.equal(heard, before);
});

test('an event is deleted and restored through the event repository alone', async () => {
  const { actions, calls, outcomes } = setup();
  await actions.act(eventRef('a'), 'delete');
  assert.equal(await actions.restore(eventRef('a')), true);
  assert.deepEqual(calls.map(item => item.name), ['load event', 'change event', 'restore event']);
  assert.deepEqual(outcomes, [{ kind: 'deleted', entry: eventRef('a') }, { kind: 'restored', entry: eventRef('a') }]);
});

test('an event cannot be moved to a status', async () => {
  const { actions, named } = setup();
  await actions.act(eventRef('a'), { moveTo: 'done' });
  assert.equal(named('change event').length, 0);
  assert.ok(actions.getState().failure);
});

test('a task and an event with the same ID keep separate editors', async () => {
  const { actions } = setup();
  await actions.act(taskRef('a'), 'edit');
  const first = actions.getState().editing!;
  actions.cancelEdit();
  await actions.act(eventRef('a'), 'edit');
  actions.editSaved(first);
  assert.equal(actions.getState().editing?.kind, 'event');
});

const conflicted: EditableTask = { ...task('a'), conflicts: { title: ['a', 'b'] } };

test('a review saves the chosen values against the version it shows, then closes', async () => {
  const { actions, named, outcomes } = setup();
  await actions.act(taskRef('a'), 'review', { kind: 'task', item: conflicted });
  assert.deepEqual(outcomes, [{ kind: 'review-opened', entry: taskRef('a') }]);
  await actions.resolve({ title: 'b' });
  assert.deepEqual(named('change')[0].args.slice(0, 2), [conflicted, { kind: 'patch', fields: { title: 'b' } }]);
  assert.equal(actions.getState().reviewing, null);
});

test('a failed review stays open, and keeping the same choices repeats the same request', async () => {
  const { actions, named, failing } = setup();
  await actions.act(taskRef('a'), 'review', { kind: 'task', item: conflicted });
  failing.add('change');
  await actions.resolve({ title: 'b' });
  assert.equal(actions.getState().reviewing?.item, conflicted);
  assert.ok(actions.getState().failure);
  failing.clear();
  await actions.resolve({ title: 'b' });
  const [first, second] = named('change').map(item => item.args[2]);
  assert.equal(first, second);
  assert.equal(actions.getState().reviewing, null);
});

test('cancelling a review changes nothing, and a settled conflict has nothing to review', async () => {
  const { actions, named } = setup();
  await actions.act(taskRef('a'), 'review', { kind: 'task', item: conflicted });
  actions.cancelReview();
  assert.equal(actions.getState().reviewing, null);
  await actions.act(taskRef('a'), 'review');
  assert.equal(actions.getState().reviewing, null);
  assert.equal(named('change').length, 0);
});
