import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { DriveTransportError } from '../../src/shared/sync/drive/driveTransport';
import { createSyncNow } from '../../src/shared/sync/drive/syncNow';
import type { GoogleGrant } from '../../src/shared/sync/google/credentials';
import { FakeDrive } from '../helpers/fakeDrive';
import { openTestDatabase } from '../helpers/sqliteDriver';

const grant: GoogleGrant = { accessToken: 'tok', expiresAt: Date.now() + 3_600_000, account: { sub: 'account-a', email: 'a@x.com' } };
const handbook = (id: string) => ({
  id, name: 'AY2026/27 · Semester 1', educationLevel: 'university' as const, studyYear: 2, academicPeriod: 'semester-1' as const,
  academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
});
const draft = (id: string) => ({ id, title: id, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null });

type UploadFiles = NonNullable<Parameters<typeof createSyncNow>[0]['uploadFiles']>;
async function device(cloud: FakeDrive, options: { grant?: GoogleGrant | null; renews?: boolean; uploadFiles?: UploadFiles } = {}) {
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const managedDatabase = createManagedDatabase(async () => database);
  const repository = createTaskRepository('sync-now', { managedDatabase });
  const academic = createAcademicRepository('sync-now', { managedDatabase });
  const calls = { opened: 0, rejected: [] as string[], commits: 0 };
  const account = {
    // Like the real connection, a rejected grant is gone until the user reconnects, unless silent renewal replaces it.
    grant: () => calls.rejected.length
      ? (options.renews ? { ...grant, accessToken: 'renewed' } : null)
      : options.grant === undefined ? grant : options.grant,
    reportRejected: async (token: string) => { calls.rejected.push(token); },
  };
  const sync = createSyncNow({
    account, managedDatabase, countRecords: async () => ({ tasks: await repository.count(), events: 0, handbooks: await academic.countHandbooks() }),
    openTransport: async () => { calls.opened++; return cloud; },
    onRemoteCommit: () => { calls.commits++; },
    uploadFiles: options.uploadFiles,
  });
  const pending = async () => Number((await database.query('SELECT COUNT(*) AS n FROM sync_record_uploads'))[0].n);
  return { database, repository, academic, sync, calls, pending };
}

test('first sync claims an empty cloud and publishes local tasks', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('one'));
  await a.repository.save(draft('two'));
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'done', published: 2, received: 0, attention: 0, tooLarge: 0, more: false, local: { tasks: 2, events: 0, handbooks: 0 } });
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
  assert.deepEqual(b.sync.getState(), { status: 'done', published: 0, received: 2, attention: 0, tooLarge: 0, more: false, local: { tasks: 2, events: 0, handbooks: 0 } });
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
  assert.deepEqual(a.calls.rejected, ['tok']);
  assert.equal(await a.pending(), 1);
});

test('offline sync keeps tasks and says to retry online', async () => {
  const cloud = new FakeDrive();
  cloud.offline = true;
  const a = await device(cloud);
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), {
    status: 'error', message: "Couldn't reach Google. Your data is safe on this device. Try again when you're online.",
  });
});

test('full storage while saving received data says to check storage', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('from-a'));
  await a.sync.sync();
  const b = await device(cloud);
  await b.database.execute("CREATE TRIGGER full BEFORE INSERT ON sync_record_views BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END");
  await b.sync.sync();
  assert.deepEqual(b.sync.getState(), {
    status: 'error', message: "Couldn't save synced data on this device. Check available storage and try again.",
  });
});

test('two tabs syncing at once both finish, one after the other, without duplicate uploads', async () => {
  const cloud = new FakeDrive();
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const repository = createTaskRepository('two-tabs', { openDatabase: async () => database });
  await repository.save(draft('one')); await repository.save(draft('two'));
  const tab = () => createSyncNow({
    account: { grant: () => grant, reportRejected: async () => {} }, managedDatabase: createManagedDatabase(async () => database),
    countRecords: async () => ({ tasks: await repository.count(), events: 0, handbooks: 0 }), openTransport: async () => cloud,
  });
  const first = tab(), second = tab();
  await Promise.all([first.sync(), second.sync()]);
  assert.partialDeepStrictEqual(first.getState(), { status: 'done' });
  assert.partialDeepStrictEqual(second.getState(), { status: 'done' });
  assert.equal(cloud.creates.length, 2);
});

test('two quick syncs run once', async () => {
  const a = await device(new FakeDrive());
  const states: string[] = [];
  a.sync.subscribe(() => states.push(a.sync.getState().status));
  await Promise.all([a.sync.sync(), a.sync.sync()]);
  assert.equal(a.calls.opened, 1);
  assert.deepEqual(states, ['running', 'done']);
});

// Device A owns the account's cloud data with two tasks; device B has two tasks of its own.
async function offerSetup(bOptions: { renews?: boolean } = {}) {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('a1'));
  await a.repository.save(draft('a2'));
  await a.sync.sync();
  const b = await device(cloud, bOptions);
  await b.repository.save(draft('b1'));
  await b.repository.save(draft('b2'));
  return { cloud, a, b };
}

test('a device with its own tasks gets a merge offer with both counts', async () => {
  const { cloud, b } = await offerSetup();
  await b.sync.sync();
  assert.deepEqual(b.sync.getState(), { status: 'merge-offer', claimId: cloud.claims[0].id, local: { tasks: 2, events: 0, handbooks: 0 }, cloud: { tasks: 2, events: 0, handbooks: 0 } });
  assert.equal(await b.pending(), 2);
});

test('the merge offer counts Handbooks on this device and in the account', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.academic.saveHandbook(handbook('a-handbook'), 'a-timetable');
  await a.sync.sync();
  const b = await device(cloud);
  await b.academic.saveHandbook(handbook('b-handbook'), 'b-timetable');
  await b.repository.save(draft('b1'));
  await b.sync.sync();
  assert.partialDeepStrictEqual(b.sync.getState(), { status: 'merge-offer', local: { tasks: 1, events: 0, handbooks: 1 }, cloud: { tasks: 0, events: 0, handbooks: 1 } });
});

test('the merge offer shows no cloud count when some cloud files are unlabelled', async () => {
  const { cloud, b } = await offerSetup();
  const [first] = cloud.objects.values();
  delete first.record;
  await b.sync.sync();
  assert.partialDeepStrictEqual(b.sync.getState(), { status: 'merge-offer', cloud: null });
});

test('a cloud that cannot be listed gives an error, not an offer with zero', async () => {
  const { cloud, b } = await offerSetup();
  cloud.listRecords = async () => { throw new DriveTransportError(0); };
  await b.sync.sync();
  assert.deepEqual(b.sync.getState(), {
    status: 'error', message: "Couldn't reach Google. Your data is safe on this device. Try again when you're online.",
  });
});

test('merge from the offer syncs both devices together', async () => {
  const { a, b } = await offerSetup();
  await b.sync.sync();
  const offer = b.sync.getState();
  assert.equal(offer.status, 'merge-offer');
  await b.sync.merge(offer.status === 'merge-offer' ? offer.claimId : '');
  assert.equal(b.sync.getState().status, 'done');
  assert.equal(await b.repository.count(), 4);
  await a.sync.sync();
  assert.equal(await a.repository.count(), 4);
});

test('merging against a claim that changed shows the offer again', async () => {
  const { b } = await offerSetup();
  await b.sync.merge('stale-claim');
  assert.equal(b.sync.getState().status, 'merge-offer');
  assert.equal(await b.repository.count(), 2);
});

test('a merge interrupted by a 401 that renewal fixes is retried as a merge', async () => {
  const { cloud, b } = await offerSetup({ renews: true });
  await b.sync.sync();
  const offer = b.sync.getState();
  const listClaims = cloud.listClaims.bind(cloud);
  let rejectOnce = true;
  cloud.listClaims = async () => {
    if (rejectOnce) { rejectOnce = false; throw new DriveTransportError(401); }
    return listClaims();
  };
  await b.sync.merge(offer.status === 'merge-offer' ? offer.claimId : '');
  assert.deepEqual(b.calls.rejected, ['tok']);
  assert.equal(b.sync.getState().status, 'done');
  assert.equal(await b.repository.count(), 4);
});

test("a reset during a run discards that run's result", async () => {
  const { b } = await offerSetup();
  const running = b.sync.sync();
  b.sync.reset();
  await running;
  assert.deepEqual(b.sync.getState(), { status: 'idle' });
});

test('disconnecting during a run stops it before more uploads are acknowledged', async () => {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('one')); await a.repository.save(draft('two'));
  const create = cloud.create.bind(cloud);
  cloud.create = async (...args: Parameters<FakeDrive['create']>) => {
    const stored = await create(...args);
    a.sync.reset();
    return stored;
  };
  await a.sync.sync();
  assert.deepEqual(a.sync.getState(), { status: 'idle' });
  assert.equal(cloud.creates.length, 1);
  assert.equal(await a.pending(), 2, 'nothing was acknowledged after the disconnect');
});

test('Sync now pressed while a reset run finishes gets a run of its own', async () => {
  const a = await device(new FakeDrive());
  await a.repository.save(draft('one'));
  const discarded = a.sync.sync();
  a.sync.reset();
  const requested = a.sync.sync();
  await Promise.all([discarded, requested]);
  assert.equal(a.calls.opened, 2);
  assert.partialDeepStrictEqual(a.sync.getState(), { status: 'done' });
});

test('cancel pauses until Sync now is pressed again', async () => {
  const { b } = await offerSetup();
  await b.sync.sync();
  b.sync.cancelMerge();
  assert.deepEqual(b.sync.getState(), { status: 'paused' });
  await b.sync.sync();
  assert.equal(b.sync.getState().status, 'merge-offer');
});

test('reset clears a pause', async () => {
  const { b } = await offerSetup();
  await b.sync.sync();
  b.sync.cancelMerge();
  b.sync.reset();
  assert.deepEqual(b.sync.getState(), { status: 'idle' });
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
    message: 'This device’s data is linked to a different Google account. Syncing with this account is paused until switching accounts is available. Your data stays on this device.',
  });
  assert.equal(cloud.claims.length, 1);
});

test('a 401 fixed by silent renewal retries once and finishes', async () => {
  const cloud = new FakeDrive();
  const create = cloud.create.bind(cloud);
  let rejectOnce = true;
  cloud.create = async (...args) => {
    if (rejectOnce) { rejectOnce = false; throw new DriveTransportError(401); }
    return create(...args);
  };
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const managedDatabase = createManagedDatabase(async () => database);
  const repository = createTaskRepository('sync-now-renewed', { managedDatabase });
  let current: GoogleGrant | null = grant;
  const sync = createSyncNow({
    account: { grant: () => current, reportRejected: async () => { current = { ...grant, accessToken: 'renewed' }; } },
    managedDatabase, countRecords: async () => ({ tasks: await repository.count(), events: 0, handbooks: 0 }), openTransport: async () => cloud,
  });
  await repository.save(draft('one'));
  await sync.sync();
  assert.partialDeepStrictEqual(sync.getState(), { status: 'done', published: 1 });
});

test('a sync uploads file contents after records, and more file work asks for another run', async () => {
  const seen: string[] = [];
  const a = await device(new FakeDrive(), { uploadFiles: async ({ scope, guard }) => {
    await guard();
    seen.push(scope.appDataId);
    return { more: true };
  } });
  await a.repository.save(draft('t1'));
  await a.sync.sync();
  const state = a.sync.getState();
  assert.equal(state.status, 'done');
  assert.equal(state.status === 'done' && state.more, true);
  assert.equal(seen.length, 1);
});

test('a file upload that breaks does not turn a finished record sync into an error', async () => {
  const a = await device(new FakeDrive(), { uploadFiles: async () => { throw new Error('contents unreadable'); } });
  await a.repository.save(draft('t1'));
  await a.sync.sync();
  assert.equal(a.sync.getState().status, 'done');
  assert.equal(await a.pending(), 0);
});
