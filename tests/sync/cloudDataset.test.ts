import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { resolveCloudDataset } from '../../src/shared/sync/drive/cloudDataset';
import { DriveTransportError, type ClaimFile, type DatasetClaim, type DatasetClaimTransport } from '../../src/shared/sync/drive/driveTransport';
import { openTestDatabase } from '../helpers/sqliteDriver';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 10, minute)).toISOString();
const draft = (id: string) => ({ id, title: id, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null });

function fakeClaims() {
  let ids = 0, minute = 10;
  const fake = {
    accountSub: 'account-a',
    claims: [] as ClaimFile[],
    createCalls: 0,
    loseCreateReply: false,
    failListOnce: false,
    hideListOnce: false,
    beforeList: undefined as undefined | (() => Promise<void>),
    async generateId() { return `claim-${++ids}`; },
    async createClaim(id: string, claim: DatasetClaim) {
      fake.createCalls++;
      if (fake.claims.some(item => item.id === id)) throw new DriveTransportError(409);
      fake.claims.push({ id, ...claim, createdTime: at(minute++) });
      if (fake.loseCreateReply) { fake.loseCreateReply = false; throw new DriveTransportError(0); }
    },
    async listClaims() {
      await fake.beforeList?.();
      if (fake.failListOnce) { fake.failListOnce = false; throw new DriveTransportError(0); }
      if (fake.hideListOnce) { fake.hideListOnce = false; return []; }
      return [...fake.claims].sort((a, b) => a.createdTime.localeCompare(b.createdTime) || a.id.localeCompare(b.id));
    },
  };
  return fake satisfies DatasetClaimTransport;
}

async function device() {
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const repository = createTaskRepository('cloud-dataset', { openDatabase: async () => database });
  const localId = String((await database.query('SELECT id FROM app_data'))[0].id);
  return { database, repository, localId };
}

const appDataId = async (database: Database) => String((await database.query('SELECT id FROM app_data'))[0].id);
const rows = (database: Database) => database.query('SELECT account_sub, app_data_id, claim_file_id, status FROM cloud_datasets');

test('an empty cloud is claimed with the local workspace ID', async () => {
  const { database, localId } = await device();
  const cloud = fakeClaims();
  assert.deepEqual(await resolveCloudDataset(database, cloud), {
    status: 'ready', scope: { accountSub: 'account-a', appDataId: localId, generation: 1 },
  });
  assert.equal(cloud.claims.length, 1);
  assert.deepEqual(await rows(database), [{ account_sub: 'account-a', app_data_id: localId, claim_file_id: 'claim-1', status: 'bound' }]);
});

test('an ambiguous claim upload is retried with the same file ID', async () => {
  const { database, localId } = await device();
  const cloud = fakeClaims();
  cloud.loseCreateReply = true;
  cloud.failListOnce = true;
  await assert.rejects(resolveCloudDataset(database, cloud), DriveTransportError);
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  assert.deepEqual(cloud.claims.map(claim => claim.id), ['claim-1']);
  assert.deepEqual(await rows(database), [{ account_sub: 'account-a', app_data_id: localId, claim_file_id: 'claim-1', status: 'bound' }]);
});

test('an empty device joins existing cloud data', async () => {
  const { database } = await device();
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.deepEqual(await resolveCloudDataset(database, cloud), {
    status: 'ready', scope: { accountSub: 'account-a', appDataId: 'other-id', generation: 1 },
  });
  assert.equal(await appDataId(database), 'other-id');
  assert.equal(cloud.createCalls, 0);
});

test('a device with tasks is blocked by existing cloud data', async () => {
  const { database, repository, localId } = await device();
  await repository.save(draft('mine'));
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'local-data' });
  assert.equal(await appDataId(database), localId);
  assert.equal(await repository.count(), 1);
  assert.deepEqual(await rows(database), []);
});

test('a device with only a Handbook is blocked by existing cloud data', async () => {
  const { database, localId } = await device();
  await createAcademicRepository('claims-academic', { openDatabase: async () => database }).saveHandbook({
    id: 'handbook', name: 'AY2026/27 · Semester 1', educationLevel: 'university', studyYear: 2, academicPeriod: 'semester-1',
    academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
  }, 'timetable');
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'local-data' });
  assert.equal(await appDataId(database), localId);
});

test('a task saved just before joining blocks the join', async () => {
  const { database, repository, localId } = await device();
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  cloud.beforeList = async () => { cloud.beforeList = undefined; await repository.save(draft('late')); };
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'local-data' });
  assert.equal(await appDataId(database), localId);
  assert.equal(await repository.count(), 1);
});

test('losing a simultaneous claim blocks the device that has tasks', async () => {
  const { database, repository, localId } = await device();
  await repository.save(draft('mine'));
  const cloud = fakeClaims();
  // The other device's claim lands first but only becomes visible after this device has claimed.
  cloud.beforeList = async () => {
    if (!cloud.createCalls) return;
    cloud.beforeList = undefined;
    cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  };
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'local-data' });
  assert.equal(await appDataId(database), localId);
  assert.deepEqual(await rows(database), []);
});

test('a bound device that later sees an earlier claim stops with lost-race', async () => {
  const { database, repository, localId } = await device();
  await repository.save(draft('mine'));
  const cloud = fakeClaims();
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'lost-race' });
  assert.equal(await appDataId(database), localId);
  assert.equal((await rows(database)).length, 1);
});

test('reconnecting a device that owns the winning claim is ready without a new claim', async () => {
  const { database, localId } = await device();
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'mine-earlier', appDataId: localId, generation: 1, createdTime: at(1) });
  assert.deepEqual(await resolveCloudDataset(database, cloud), {
    status: 'ready', scope: { accountSub: 'account-a', appDataId: localId, generation: 1 },
  });
  assert.equal(cloud.createCalls, 0);
});

test('a failed claim listing never counts as an empty cloud', async () => {
  const { database } = await device();
  const cloud = fakeClaims();
  cloud.failListOnce = true;
  await assert.rejects(resolveCloudDataset(database, cloud), DriveTransportError);
  assert.equal(cloud.createCalls, 0);
  assert.deepEqual(await rows(database), []);
});

test('a workspace bound to another account is never claimed in a new account', async () => {
  const { database, localId } = await device();
  await database.execute('INSERT INTO drive_bindings VALUES (?, 1, ?, NULL, NULL)', [localId, 'account-b']);
  const cloud = fakeClaims();
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'other-account' });
  assert.equal(cloud.createCalls, 0);
  assert.deepEqual(await rows(database), []);
});

test('a claim left unconfirmed in one account blocks claiming the workspace in another', async () => {
  const { database } = await device();
  const first = fakeClaims();
  const listClaims = first.listClaims;
  let lists = 0;
  first.listClaims = async () => { if (++lists === 2) throw new DriveTransportError(0); return listClaims(); };
  await assert.rejects(resolveCloudDataset(database, first), DriveTransportError);
  assert.equal(first.claims.length, 1);

  const second = fakeClaims();
  second.accountSub = 'account-b';
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, second), { status: 'blocked', reason: 'other-account' });
  assert.equal(second.createCalls, 0);
});

test('an empty bound device that later sees an earlier claim joins it', async () => {
  const { database } = await device();
  const cloud = fakeClaims();
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.deepEqual(await resolveCloudDataset(database, cloud), {
    status: 'ready', scope: { accountSub: 'account-a', appDataId: 'other-id', generation: 1 },
  });
  assert.equal(await appDataId(database), 'other-id');
});

test('a bound device whose claims disappeared reports a missing cloud copy', async () => {
  const { database } = await device();
  const cloud = fakeClaims();
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  cloud.claims.length = 0;
  assert.partialDeepStrictEqual(await resolveCloudDataset(database, cloud), { status: 'blocked', reason: 'cloud-missing' });
});

test('a claim the listing does not show yet keeps its file ID for the retry', async () => {
  const { database } = await device();
  const cloud = fakeClaims();
  cloud.loseCreateReply = true;
  const listClaims = cloud.listClaims;
  let lists = 0;
  cloud.listClaims = async () => (++lists === 2 ? [] : listClaims());
  await assert.rejects(resolveCloudDataset(database, cloud));
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  assert.deepEqual(cloud.claims.map(claim => claim.id), ['claim-1']);
});

test('local-data and lost-race results name the winning claim', async () => {
  const joining = await device();
  await joining.repository.save(draft('mine'));
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  const blocked = await resolveCloudDataset(joining.database, cloud);
  assert.equal(blocked.status === 'blocked' && blocked.reason === 'local-data' && blocked.winner.id, 'theirs');

  const racing = await device();
  await racing.repository.save(draft('mine'));
  const later = fakeClaims();
  assert.equal((await resolveCloudDataset(racing.database, later)).status, 'ready');
  later.claims.push({ id: 'earlier', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  const lost = await resolveCloudDataset(racing.database, later);
  assert.equal(lost.status === 'blocked' && lost.reason === 'lost-race' && lost.winner.id, 'earlier');
});

test('tasks left in an old local scope do not block joining', async () => {
  const { database } = await device();
  await database.execute("INSERT INTO sync_record_documents VALUES ('old-scope', 1, 'task', 'old-task', 'body')");
  await database.execute("INSERT INTO sync_record_views VALUES ('old-scope', 1, 'task', 'old-task', NULL, '{}', 0, '{}', '[]', 0)");
  const cloud = fakeClaims();
  cloud.claims.push({ id: 'theirs', appDataId: 'other-id', generation: 1, createdTime: at(1) });
  assert.equal((await resolveCloudDataset(database, cloud)).status, 'ready');
  assert.equal(await appDataId(database), 'other-id');
});
