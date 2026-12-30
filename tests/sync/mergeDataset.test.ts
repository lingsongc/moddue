import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createEventRepository } from '../../src/shared/features/events/data-access/eventRepository';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { DriveTransportError } from '../../src/shared/sync/drive/driveTransport';
import { mergeIntoCloudDataset } from '../../src/shared/sync/drive/mergeDataset';
import { createSyncNow } from '../../src/shared/sync/drive/syncNow';
import { countPendingUploads, readLocalScope } from '../../src/shared/sync/localRecords';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import type { GoogleGrant } from '../../src/shared/sync/google/credentials';
import { samples } from '../helpers/annotations';
import { FakeDrive } from '../helpers/fakeDrive';
import { openTestDatabase } from '../helpers/sqliteDriver';

const grant: GoogleGrant = { accessToken: 'tok', expiresAt: Date.now() + 3_600_000, account: { sub: 'account-a', email: 'a@x.com' } };
const handbookDraft = {
  id: 'handbook', name: 'AY2026/27 · Semester 1', educationLevel: 'university' as const, studyYear: 2, academicPeriod: 'semester-1' as const,
  academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
};
const draft = (id: string) => ({ id, title: `Title ${id}`, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null });

async function device(cloud: FakeDrive) {
  const database = openTestDatabase(':memory:');
  await migrateDatabase(database);
  const managedDatabase = createManagedDatabase(async () => database);
  const repository = createTaskRepository('merge-dataset', { managedDatabase });
  const sync = createSyncNow({
    account: { grant: () => grant, reportRejected: async () => {} },
    managedDatabase, countRecords: async () => ({ tasks: await repository.count(), events: 0, handbooks: 0 }), openTransport: async () => cloud,
  });
  return { database, repository, sync };
}

const appData = async (database: Database) => (await database.query('SELECT id, generation FROM app_data'))[0];
const titles = async (database: Database) => {
  const id = String((await appData(database)).id);
  return (await database.query("SELECT entity_id AS task_id, json_extract(record_json, '$.title') AS title FROM sync_record_views WHERE app_data_id = ? AND entity_type = 'task' AND deleted = 0 ORDER BY entity_id", [id]))
    .map(row => `${row.task_id}:${row.title}`);
};

// Device A owns the account's cloud data with two tasks; device B has three tasks of its own.
async function twoDevices() {
  const cloud = new FakeDrive();
  const a = await device(cloud);
  await a.repository.save(draft('a1'));
  await a.repository.save(draft('a2'));
  await a.sync.sync();
  const b = await device(cloud);
  for (const id of ['b1', 'b2', 'b3']) await b.repository.save(draft(id));
  return { cloud, a, b, claimId: cloud.claims[0].id };
}

test('merge copies live local tasks into the cloud dataset and queues them for upload', async () => {
  const { cloud, a, b, claimId } = await twoDevices();
  const result = await mergeIntoCloudDataset(b.database, cloud, claimId);
  assert.equal(result.status === 'merged' && result.copied, 3);
  assert.deepEqual(await appData(b.database), await appData(a.database));
  assert.equal(await b.repository.count(), 3);
  assert.equal(await countPendingUploads(b.database), 3);
  assert.deepEqual(await titles(b.database), ['b1:Title b1', 'b2:Title b2', 'b3:Title b3']);
});

test('merge copies Handbooks with their timetables and keeps the open Handbook', async () => {
  const { cloud, b, claimId } = await twoDevices();
  const academic = createAcademicRepository('merge-academic', { openDatabase: async () => b.database });
  await academic.saveHandbook(handbookDraft, 'timetable');
  const result = await mergeIntoCloudDataset(b.database, cloud, claimId);
  assert.equal(result.status === 'merged' && result.copied, 5);
  const current = await academic.currentHandbook();
  assert.equal(current?.handbook.id, 'handbook');
  assert.equal(current?.handbook.appDataId, (await appData(b.database)).id);
  assert.equal(current?.timetable.id, 'timetable');
});

test('deleted local tasks are not copied', async () => {
  const { cloud, b, claimId } = await twoDevices();
  await b.database.execute("UPDATE sync_record_views SET deleted = 1 WHERE entity_id = 'b2'");
  const result = await mergeIntoCloudDataset(b.database, cloud, claimId);
  assert.equal(result.status === 'merged' && result.copied, 2);
  assert.deepEqual(await titles(b.database), ['b1:Title b1', 'b3:Title b3']);
});

test('merging into a cloud dataset leaves out a deleted module’s classes and tasks', async () => {
  const { cloud, b, claimId } = await twoDevices();
  const academic = createAcademicRepository('merge-deleted-module', { openDatabase: async () => b.database });
  const { handbook } = await academic.saveHandbook(handbookDraft, 'timetable');
  const { module } = await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [{ schemaVersion: 1, id: 's', appDataId: handbook.appDataId, timetableId: 'timetable',
    moduleId: 'm', weekday: 'MON', startTime: '10:00', endTime: '12:00', timezone: 'Asia/Singapore', location: null, sessionType: 'Lecture',
    classNumber: null, weekPattern: { kind: 'all' } }], removedSlots: [] });
  await b.repository.save({ ...draft('in-module'), moduleId: 'm' });
  await academic.deleteModule(module);
  const result = await mergeIntoCloudDataset(b.database, cloud, claimId);
  assert.equal(result.status === 'merged' && result.copied, 5);
  assert.deepEqual(await titles(b.database), ['b1:Title b1', 'b2:Title b2', 'b3:Title b3']);
});

test('a claim that changed since the preview merges nothing', async () => {
  const { cloud, b } = await twoDevices();
  const before = await appData(b.database);
  assert.deepEqual(await mergeIntoCloudDataset(b.database, cloud, 'some-other-claim'), { status: 'changed' });
  assert.deepEqual(await appData(b.database), before);
  assert.equal(await b.repository.count(), 3);
});

test('merging again after success copies nothing twice', async () => {
  const { cloud, b, claimId } = await twoDevices();
  await mergeIntoCloudDataset(b.database, cloud, claimId);
  const again = await mergeIntoCloudDataset(b.database, cloud, claimId);
  assert.equal(again.status === 'merged' && again.copied, 0);
  assert.equal(await b.repository.count(), 3);
});

test('a failed claim listing leaves the device unchanged', async () => {
  const { cloud, b, claimId } = await twoDevices();
  const before = await appData(b.database);
  cloud.offline = true;
  await assert.rejects(mergeIntoCloudDataset(b.database, cloud, claimId), DriveTransportError);
  assert.deepEqual(await appData(b.database), before);
});

test('after merging, sync uploads the copied tasks and receives the cloud ones', async () => {
  const { cloud, a, b, claimId } = await twoDevices();
  await mergeIntoCloudDataset(b.database, cloud, claimId);
  await b.sync.sync();
  assert.partialDeepStrictEqual(b.sync.getState(), { status: 'done', published: 3, received: 2 });
  assert.equal(await b.repository.count(), 5);
  await a.sync.sync();
  assert.equal(await a.repository.count(), 5);
});

test('a live event is copied into the cloud dataset and counted in the offer', async () => {
  const cloud = new FakeDrive();
  const save = (database: Database, id: string) => createEventRepository('merge-dataset', { openDatabase: async () => database })
    .save({ id, title: id, moduleId: null, when: { allDay: true, startDate: '2026-06-12', endDate: '2026-06-13' } });
  const a = await device(cloud);
  await save(a.database, 'cloud-event');
  await a.sync.sync();
  const b = await device(cloud);
  await save(b.database, 'local-event');
  await b.sync.sync();
  const offer = b.sync.getState();
  assert.ok(offer.status === 'merge-offer');
  assert.equal(offer.cloud?.events, 1);
  await b.sync.merge(offer.claimId);
  const { events } = await createEventRepository('merge-dataset', { openDatabase: async () => b.database }).list();
  assert.deepEqual(events.map(item => item.record.id).sort(), ['cloud-event', 'local-event']);
});

test('a PDF’s annotations go with it into the cloud dataset, but not those of a deleted PDF', async () => {
  const { cloud, b, claimId } = await twoDevices();
  const files = createAttachmentRepository(createMemoryContentStore(), 'merge-annotations', { openDatabase: async () => b.database });
  const local = await readLocalScope(b.database);
  const store = await createRecordDocumentStore(b.database, local);
  for (const [attachmentId, sample] of [['kept', samples.pen], ['deleted', samples.comment]] as const) {
    await files.add({ id: attachmentId, moduleId: null, filename: `${attachmentId}.pdf`, contents: new Blob([attachmentId], { type: 'application/pdf' }) });
    await store.save({ requestId: sample.id, type: 'annotation', id: sample.id,
      command: { kind: 'create', record: { ...sample, attachmentId, appDataId: local.appDataId } } });
  }
  await files.addPicture({ ...samples.picture, attachmentId: 'kept' }, new Blob(['image'], { type: 'image/png' }));
  await files.remove('deleted');
  await mergeIntoCloudDataset(b.database, cloud, claimId);
  const merged = await createRecordDocumentStore(b.database, await readLocalScope(b.database));
  assert.deepEqual((await merged.list('annotation')).map(item => [item.record.id, item.record.attachmentId, item.record.strokes]),
    [['pen', 'kept', samples.pen.strokes], ['picture', 'kept', null]]);
  assert.equal((await merged.read('attachment', 'image'))?.view.record.embedded, true);
  assert.equal((await files.contents('image')).status, 'ok');
});
