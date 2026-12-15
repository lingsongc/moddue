import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createConnectedAccountStore } from '../../src/shared/sync/google/connectedAccountStore';
import { openTestDatabase } from '../helpers/sqliteDriver';

async function withDatabaseFile(run: (open: () => ReturnType<typeof createManagedDatabase>) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-account-'));
  const file = join(dir, 'account.sqlite');
  const open = () => createManagedDatabase(async () => {
    const db = openTestDatabase(file);
    await migrateDatabase(db);
    return db;
  });
  try { await run(open); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('read returns null on a fresh database', async () => {
  await withDatabaseFile(async open => {
    const managedDatabase = open();
    assert.equal(await createConnectedAccountStore(managedDatabase).read(), null);
    await managedDatabase.close();
  });
});

test('save then read returns the account after reopening the database', async () => {
  await withDatabaseFile(async open => {
    let managedDatabase = open();
    await createConnectedAccountStore(managedDatabase).save({ sub: 's1', email: 'a@x.com' });
    await managedDatabase.close();
    managedDatabase = open();
    assert.deepEqual(await createConnectedAccountStore(managedDatabase).read(), { sub: 's1', email: 'a@x.com' });
    await managedDatabase.close();
  });
});

test('save refuses a different account while one is stored', async () => {
  await withDatabaseFile(async open => {
    const managedDatabase = open();
    const store = createConnectedAccountStore(managedDatabase);
    assert.equal(await store.save({ sub: 's1', email: 'a@x.com' }), true);
    assert.equal(await store.save({ sub: 's2', email: 'b@x.com' }), false);
    assert.equal(await store.save({ sub: 's1', email: 'new@x.com' }), true);
    assert.deepEqual(await store.read(), { sub: 's1', email: 'new@x.com' });
    const rows = await managedDatabase.run(db => db.query('SELECT COUNT(*) AS n FROM connected_google_account'));
    assert.equal(rows[0].n, 1);
    await managedDatabase.close();
  });
});

test('clear removes the account and leaves task tables untouched', async () => {
  await withDatabaseFile(async open => {
    const managedDatabase = open();
    const store = createConnectedAccountStore(managedDatabase);
    const tasks = createTaskRepository('account-tasks', { managedDatabase });
    await tasks.save({ id: 'task-1', title: 'Essay', moduleId: null, category: 'assignment', status: 'pending', deadline: null });
    await store.save({ sub: 's1', email: 'a@x.com' });
    await store.clear();
    assert.equal(await store.read(), null);
    assert.equal(await tasks.count(), 1);
    await managedDatabase.close();
  });
});
