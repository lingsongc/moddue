import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { createTaskRepository, type NewTask } from '../../src/features/tasks/data-access/taskRepository';
import { createTaskDocumentStore } from '../../src/sync/taskDocumentStore';
import { loadTaskDocument, projectTaskDocument } from '../../src/sync/taskDocument';
import { openTestDatabase } from '../sync/sqliteDriver';

const input: NewTask = {
  id: 'app-task', title: '  Offline task  ', moduleId: null, category: 'assignment',
  status: 'pending', deadline: null, createdAt: '2026-12-04T01:00:00Z',
};

test('app save survives reopen with native state, projection, pending candidate and original receipt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-app-'));
  const file = join(dir, 'tasks.sqlite');
  let db = openTestDatabase(file);
  await migrateDatabase(db);
  let repo = createTaskRepository('app-test', { openDatabase: async () => db });
  try {
    const saved = await repo.save(input);
    await repo.close();
    db = openTestDatabase(file);
    await migrateDatabase(db);
    repo = createTaskRepository('app-test', { openDatabase: async () => db });
    assert.equal(await repo.count(), 1);
    const [{ id, generation }] = await db.query('SELECT id, generation FROM app_data');
    const store = await createTaskDocumentStore(db, { appDataId: String(id), generation: Number(generation) });
    const [pending] = await store.pending();
    assert.equal(projectTaskDocument(loadTaskDocument(pending.bytes)).record.title, 'Offline task');
    const originalHeads = (await store.read(input.id))!.view.heads;
    const context = (await store.read(input.id))!.bytes;
    await store.save({ requestId: 'later-edit', taskId: input.id, command: { kind: 'change', context, edit: { kind: 'patch', fields: { title: 'Edited elsewhere' } } } });
    assert.deepEqual(await repo.save(input), saved, 'retry returns the original receipt');
    assert.equal((await store.read(input.id))!.view.record.title, 'Edited elsewhere');
    assert.notDeepEqual((await store.read(input.id))!.view.heads, originalHeads);
    await assert.rejects(repo.save({ ...input, createdAt: '2026-12-05T01:00:00Z' }), /intent|conflict/i);
    const recovered = await repo.unconfirmedSaves();
    assert.deepEqual(recovered, [{ requestId: 'create:app-task', record: saved }]);
    await repo.confirmSave(recovered[0].requestId);
    assert.deepEqual(await repo.unconfirmedSaves(), []);
    assert.equal((await store.pending()).length, 1, 'UI confirmation never acknowledges transport work');
    await repo.close();
    db = openTestDatabase(file);
    repo = createTaskRepository('app-test', { openDatabase: async () => db });
    assert.deepEqual(await repo.unconfirmedSaves(), [], 'confirmation survives restart');
  } finally {
    await repo.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('app count reads only live projections in the local dataset and generation', async () => {
  const db = openTestDatabase(':memory:');
  await migrateDatabase(db);
  const repo = createTaskRepository('scoped-count', { openDatabase: async () => db });
  try {
    const record = await repo.save(input);
    const scope = { appDataId: record.appDataId, generation: 1 };
    const store = await createTaskDocumentStore(db, scope);
    const context = (await store.read(input.id))!.bytes;
    await store.save({ requestId: 'delete', taskId: input.id, command: { kind: 'change', context, edit: { kind: 'delete' } } });
    for (const other of [{ ...scope, generation: 2 }, { appDataId: 'other-dataset', generation: 1 }]) {
      const isolated = await createTaskDocumentStore(db, other);
      await isolated.save({ requestId: 'other', taskId: 'other', command: { kind: 'create', record: { ...record, id: 'other', appDataId: other.appDataId } } });
    }
    assert.equal(await repo.count(), 0);
  } finally { await repo.close(); }
});

test('an old development schema requires an explicit reset instead of creating a parallel store', async () => {
  const db = openTestDatabase(':memory:');
  await db.execute('CREATE TABLE app_data (id TEXT PRIMARY KEY)');
  await db.execute("INSERT INTO app_data VALUES ('old-dataset')");
  await db.execute('PRAGMA user_version=1');
  const repo = createTaskRepository('old-schema', { openDatabase: async () => db });
  try {
    await assert.rejects(repo.save(input), /reset.*development|development.*reset/i);
    assert.deepEqual(await db.query("SELECT name FROM sqlite_master WHERE name='sync_task_documents'"), []);
  } finally { await repo.close(); }
});
