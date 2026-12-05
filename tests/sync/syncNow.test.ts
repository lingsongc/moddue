import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabaseConnection } from '../../src/data/sqlite/databaseConnection';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { createTaskRepository } from '../../src/features/tasks/data-access/taskRepository';
import { DriveTransportError } from '../../src/sync/drive/driveTransport';
import { createSyncNow } from '../../src/sync/drive/syncNow';
import type { GoogleGrant } from '../../src/sync/google/credentials';
import { FakeDrive } from '../helpers/fakeDrive';
import { openTestDatabase } from '../helpers/sqliteDriver';

const grant: GoogleGrant = { accessToken: 'tok', expiresAt: Date.now() + 3_600_000, account: { sub: 'account-a', email: 'a@x.com' } };
const draft = (id: string) => ({ id, title: id, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null });
const pausedCopy = 'This Google account already has Moddue data from another device, and this device has its own tasks. Syncing is paused until merging is available. Your tasks stay on this device.';

async function device(cloud: FakeDrive, options: { grant?: GoogleGrant | null } = {}) {
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const connection = createDatabaseConnection(async () => database);
  const repository = createTaskRepository('sync-now', { connection });
  const calls = { opened: 0, rejected: 0, commits: 0 };
  const account = {
    grant: () => (options.grant === undefined ? grant : options.grant),
    reportRejected: async () => { calls.rejected++; },
  };
  const sync = createSyncNow({
    account, connection, countTasks: () => repository.count(),
    openTransport: async () => { calls.opened++; return cloud; },
    onRemoteCommit: () => { calls.commits++; },
  });
  const pending = async () => Number((await database.query('SELECT COUNT(*) AS n FROM sync_task_uploads'))[0].n);
  return { repository, sync, calls, pending };
}

test('first sync claims an empty cloud and publishes local tasks', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('one'));
  await a.repository.save(draft('two'));
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'done', published: 2, received: 0, attention: 0, more: false, localTasks: 2 });
  assert.equal(cloud.claims.length, 1);
});

test('a second empty device joins and receives the tasks', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('one'));
  await a.repository.save(draft('two'));
  await a.sync.sync();
  const b = await device(cloud);
  await b.sync.sync();
  assert.deepEqual(b.sync.getState(), { status: 'done', published: 0, received: 2, attention: 0, more: false, localTasks: 2 });
  assert.equal(b.calls.commits, 2);
});

test('no grant asks to reconnect without touching Drive', async () => {
  const a = await device(new FakeDrive(), { grant: null });
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'error', message: 'Reconnect Google to sync.' });
  assert.equal(a.calls.opened, 0);
});

test('a 401 mid-sync reports the rejected grant and keeps pending work', async () => {
  const cloud = new FakeDrive();
  cloud.create = async () => { throw new DriveTransportError(401); };
  const a = await device(cloud);
  await a.repository.save(draft('one'));
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'error', message: 'Google access ended. Reconnect to sync.' });
  assert.equal(a.calls.rejected, 1);
  assert.equal(await a.pending(), 1);
});

test('offline sync keeps tasks and says to retry online', async () => {
  const cloud = new FakeDrive();
  cloud.offline = true;
  const a = await device(cloud);
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), {
    status: 'error', message: "Couldn't reach Google. Your tasks are safe on this device. Try again when you're online.",
  });
});

test('two quick syncs run once', async () => {
  const a = await device(new FakeDrive());
  const states: string[] = [];
  a.sync.subscribe(() => states.push(a.sync.getState().status));
  await Promise.all([a.sync.sync(), a.sync.sync()]);
  assert.equal(a.calls.opened, 1);
  assert.deepEqual(states, ['running', 'done']);
});

test('blocked local data shows the paused message', async () => {
  const cloud = new FakeDrive();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: '2025-01-01T00:00:00.000Z' });
  const a = await device(cloud);
  await a.repository.save(draft('mine'));
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'error', message: pausedCopy });
  assert.equal(await a.pending(), 1);
});

test('a workspace linked to another account explains why it will not sync', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('mine'));
  await a.sync.sync();
  // The same device now signs in with another account whose Drive is empty.
  cloud.accountSub = 'account-b';
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), {
    status: 'error',
    message: 'This device’s tasks are linked to a different Google account. Syncing with this account is paused until switching accounts is available. Your tasks stay on this device.',
  });
  assert.equal(cloud.claims.length, 1);
});
