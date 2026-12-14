import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskRepository, type EditableTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import { entrySaveFailure } from '../../src/shared/features/entries/useEntrySave';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { prepareRecordChange, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { createTestDriver } from '../helpers/sqliteDriver';

// A saved task, and a way to receive another device's edit of the version it had.
async function setup() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const repo = createTaskRepository('conflicts', { openDatabase: async () => db });
  await repo.save({ id: 'a', title: 'Essay', moduleId: null, category: 'assignment', status: 'pending', deadline: null });
  const scope = await readLocalScope(db);
  const store = await createRecordDocumentStore(db, scope);
  type Fields = Record<string, unknown>;
  // Another device's edits, one after the other, starting from the version it had.
  const receive = (from: EditableTask, ...edits: Fields[]) => {
    const bytes = edits.reduce((context, fields) =>
      saveRecordDocument('task', prepareRecordChange('task', context, { kind: 'patch', fields })), from.context);
    return store.merge('task', 'a', bytes, scope);
  };
  const edit = (task: EditableTask, fields: Fields) => repo.change(task, { kind: 'patch', fields }, crypto.randomUUID());
  const load = async () => (await repo.load('a'))!;
  return { repo, receive, edit, load };
}

test('a task changed differently on two devices carries both values until one is kept', async () => {
  const { repo, receive, edit, load } = await setup();
  try {
    const original = await load();
    assert.equal(original.conflicts, undefined);
    await edit(original, { title: 'Phone' });
    await receive(original, { title: 'Laptop' });
    const conflicted = await load();
    assert.deepEqual(conflicted.conflicts, { title: ['Laptop', 'Phone'] });
    assert.deepEqual((await repo.list()).tasks[0].conflicts, { title: ['Laptop', 'Phone'] });
    // Keeping the value already shown still settles the conflict.
    await edit(conflicted, { title: conflicted.record.title });
    assert.equal((await load()).conflicts, undefined);
    assert.equal((await load()).record.title, conflicted.record.title);
  } finally { await repo.close(); }
});

test('a value that arrives during the review keeps the task in conflict', async () => {
  const { repo, receive, edit, load } = await setup();
  try {
    const original = await load();
    await edit(original, { title: 'Phone' });
    await receive(original, { title: 'Laptop' });
    const reviewed = await load();
    await receive(original, { title: 'Tablet' });
    await edit(reviewed, { title: 'Laptop' });
    assert.deepEqual((await load()).conflicts, { title: ['Laptop', 'Tablet'] });
  } finally { await repo.close(); }
});

const versionsOf = async (load: () => Promise<EditableTask>) =>
  (await load()).versions?.map(({ fields, isThisDevice }) => [isThisDevice ? 'here' : 'elsewhere', fields]);

test('values changed on one device are grouped, even when it saved them separately', async () => {
  const { repo, receive, edit, load } = await setup();
  try {
    const original = await load();
    assert.equal(original.versions, undefined);
    await edit(original, { title: 'Phone' });
    await edit(await load(), { status: 'ongoing' });
    await receive(original, { status: 'done' }, { title: 'Laptop' });
    assert.deepEqual(await versionsOf(load), [['here', { title: 'Phone', status: 'ongoing' }], ['elsewhere', { title: 'Laptop', status: 'done' }]]);
    assert.ok((await load()).versions!.every(version => version.changedAt > 0));
  } finally { await repo.close(); }
});

test('a save from a form opened before another device’s change arrived is still known as this device’s', async () => {
  const { repo, receive, edit, load } = await setup();
  try {
    const opened = await load();
    await receive(opened, { title: 'Laptop' });
    await edit(opened, { title: 'Phone' });
    assert.deepEqual(await versionsOf(load), [['here', { title: 'Phone' }], ['elsewhere', { title: 'Laptop' }]]);
  } finally { await repo.close(); }
});

test('every conflicting value is in some version after further changes by devices that saw the conflict', async () => {
  const { repo, receive, edit, load } = await setup();
  try {
    const original = await load();
    await edit(original, { title: 'Phone' });
    await receive(original, { title: 'Laptop' });
    const both = await load();
    await edit(both, { status: 'ongoing' });
    await receive(both, { status: 'done' });
    const { conflicts, versions } = await load();
    for (const field of ['title', 'status']) {
      for (const value of conflicts![field]!) assert.ok(versions!.some(version => version.fields[field] === value), `${field}: ${value}`);
    }
  } finally { await repo.close(); }
});

test('saving an edit to a task that was deleted meanwhile says so and leaves it deleted', async () => {
  const { repo, edit, load } = await setup();
  try {
    const opened = await load();
    await repo.change(opened, { kind: 'delete' }, 'delete');
    const failure = await edit(opened, { title: 'Too late' }).then(() => null, (error: unknown) => error);
    assert.match(entrySaveFailure(failure, 'task'), /This task was deleted/);
    assert.doesNotMatch(entrySaveFailure(new Error('disk full'), 'task'), /deleted/);
    assert.equal((await load()).deleted, true);
  } finally { await repo.close(); }
});
