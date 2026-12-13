import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EditableTask, TaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createTaskActions, type TaskOutcome } from '../../src/shared/features/tasks/taskActions';

const task = (id: string): EditableTask => ({ createdAt: 0, deleted: false, context: new Uint8Array([1]), record: {
  schemaVersion: 1, appDataId: 'data', id, title: id, moduleId: null, category: 'assignment', status: 'pending', deadline: null } });

// A repository holding tasks a and b, whose next calls can be made to fail or wait.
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
  const actions = createTaskActions(repository, outcome => { outcomes.push(outcome); });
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
  await actions.act('a', 'delete');
  assert.equal(actions.getState().deletedId, 'a');
  await actions.restoreDeleted();
  assert.deepEqual(named('restore').map(item => item.args), [['a']]);
  assert.equal(actions.getState().deletedId, null);
  assert.deepEqual(outcomes, [{ kind: 'deleted', id: 'a' }, { kind: 'restored', id: 'a' }]);
});

test('a failed restore keeps offering it', async () => {
  const { actions, failing } = setup();
  await actions.act('a', 'delete');
  failing.add('restore');
  await actions.restoreDeleted();
  assert.equal(actions.getState().deletedId, 'a');
  assert.ok(actions.getState().failure);
});

test('a late save for one task leaves another task’s editor open', async () => {
  const { actions } = setup();
  await actions.act('a', 'edit');
  const first = actions.getState().editing!;
  actions.cancelEdit();
  await actions.act('b', 'edit');
  actions.editSaved(first);
  assert.equal(actions.getState().editing?.record.id, 'b');
  actions.editSaved(actions.getState().editing!);
  assert.equal(actions.getState().editing, null);
});

test('only one action runs at a time', async () => {
  const { actions, named, hold } = setup();
  const release = hold();
  const first = actions.act('a', { moveTo: 'done' });
  assert.equal(actions.getState().busy, true);
  await actions.act('b', 'delete');
  release();
  await first;
  assert.equal(actions.getState().busy, false);
  assert.deepEqual(named('change').map(item => (item.args[0] as EditableTask).record.id), ['a']);
});

test('retrying a failed change reuses its request ID and context', async () => {
  const { actions, named, failing } = setup();
  failing.add('change');
  await actions.act('a', { moveTo: 'done' });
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
  await actions.act('missing', 'delete');
  assert.ok(actions.getState().failure);
  assert.equal(actions.getState().busy, false);
  assert.equal(named('change').length, 0);
  assert.deepEqual(outcomes, []);
  actions.clearFailure();
  assert.equal(actions.getState().failure, null);
});

test('editing from details uses the version on screen', async () => {
  const { actions, named } = setup();
  const displayed = task('a');
  await actions.act('a', 'edit', displayed);
  assert.equal(actions.getState().editing, displayed);
  assert.equal(named('load').length, 0);
});

test('listeners hear every state change until they unsubscribe', async () => {
  const { actions } = setup();
  let heard = 0;
  const unsubscribe = actions.subscribe(() => { heard += 1; });
  await actions.act('a', 'edit');
  assert.ok(heard > 0);
  unsubscribe();
  const before = heard;
  actions.cancelEdit();
  assert.equal(heard, before);
});
