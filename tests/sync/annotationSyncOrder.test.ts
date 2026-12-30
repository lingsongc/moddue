import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import type { DriveScope } from '../../src/shared/sync/drive/driveTransport';
import { createManualRecordSync } from '../../src/shared/sync/drive/manualRecordSync';
import { interimSnapshotLimits } from '../../src/shared/sync/drive/snapshotLimits';
import { createNoteTextStore } from '../../src/shared/sync/notes/noteTextStore';
import { createNoteVersionStore } from '../../src/shared/sync/notes/noteVersionStore';
import { createNoteVersionSync } from '../../src/shared/sync/notes/noteVersionSync';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { samples } from '../helpers/annotations';
import { FakeDrive } from '../helpers/fakeDrive';
import { paragraphUpdate } from '../helpers/noteDocs';
import { createTestDriver } from '../helpers/sqliteDriver';
import { task } from './taskDocumentFixtures';

const scope: DriveScope = { accountSub: 'account-a', appDataId: task.appDataId, generation: 1 };

async function device(cloud: FakeDrive, limits = interimSnapshotLimits) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  await db.execute('UPDATE app_data SET id = ?, generation = 1', [scope.appDataId]);
  const records = await createRecordDocumentStore(db, scope);
  const text = createNoteTextStore(db);
  /** The time of each announcement, on a clock the test moves. */
  const clock = { now: 0 }, announced: number[] = [];
  return {
    records, text, clock, announced,
    annotate: (id: string, change: Partial<AnnotationRecord> = {}) => records.save({ requestId: `add-${id}`, type: 'annotation', id,
      command: { kind: 'create', record: { ...samples.comment, ...change, id, appDataId: scope.appDataId } } }),
    addTask: () => records.save({ requestId: 'add-task', type: 'task', id: task.id, command: { kind: 'create', record: task } }),
    shown: async () => (await records.list('annotation')).length,
    sync: async () => (await createManualRecordSync({ database: db, records, transport: cloud, scope, limits, now: () => clock.now,
      notes: createNoteVersionSync({ store: createNoteVersionStore(db), scope, limits }), onRemoteCommit: () => { announced.push(clock.now); } })).sync(),
  };
}
const sentKinds = (cloud: FakeDrive) => [...cloud.objects.values()].map(file => file.noteId ? 'note text' : file.record!.type);
const count = (kinds: string[], kind: string) => kinds.filter(sent => sent === kind).length;

test('a task and a note’s text go up before a long drawing session', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  for (let index = 0; index < 150; index++) await a.annotate(`mark-${index}`);
  await a.addTask();
  await a.text.append('n', paragraphUpdate('typed'), 1);
  await a.text.release('n');

  const first = await a.sync(), sent = sentKinds(cloud);
  assert.deepEqual([sent[0], sent[1], count(sent, 'annotation')], ['task', 'note text', 98]);
  assert.deepEqual([first.published, first.more], [100, true]);

  while ((await a.sync()).more);
  assert.deepEqual([count(sentKinds(cloud), 'annotation'), (await a.records.pending()).length], [150, 0]);
});

test('an annotation changed five times before a sync goes up once, as it was left', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  await a.annotate('mark');
  for (let index = 1; index <= 5; index++) {
    await a.records.save({ requestId: `change-${index}`, type: 'annotation', id: 'mark',
      command: { kind: 'change', context: (await a.records.read('annotation', 'mark'))!.bytes, edit: { kind: 'patch', fields: { text: `Text ${index}` } } } });
  }
  await a.sync(); await b.sync();
  assert.equal(cloud.creates.length, 1);
  assert.equal((await b.records.read('annotation', 'mark'))!.view.record.text, 'Text 5');
});

test('records too large to upload don’t ask for run after run', async () => {
  const cloud = new FakeDrive(), a = await device(cloud, { ...interimSnapshotLimits, projectedBytes: 2_000 });
  await a.annotate('small');
  await a.annotate('huge', { text: 'x'.repeat(3_000) });
  await a.records.save({ requestId: 'huge-task', type: 'task', id: task.id, command: { kind: 'create', record: { ...task, title: 'x'.repeat(3_000) } } });
  const report = await a.sync();
  assert.deepEqual([report.published, report.tooLarge, report.more], [1, 2, false]);
});

test('a hundred received records are announced a few times, the last one included', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  for (let index = 0; index < 100; index++) await a.annotate(`mark-${index}`);
  await a.sync();
  cloud.beforeDownload = async () => { b.clock.now += 20; };
  await b.sync();
  assert.equal(await b.shown(), 100);
  assert.equal(b.announced[0], 20, 'the first shows straight away');
  assert.ok(b.announced.length <= 6, `${b.announced.length} announcements`);
  assert.ok(b.announced.slice(1, -1).every((time, index) => time - b.announced[index] >= 500));
  assert.equal(b.announced.at(-1), b.clock.now);
});

test('a received record doesn’t wait to be announced behind files that change nothing', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  for (const id of ['one', 'two']) await a.annotate(id);
  await a.sync();
  for (let index = 0; index < 50; index++) await b.annotate(`own-${index}`);
  cloud.beforeDownload = async () => { b.clock.now += 20; };
  await b.sync();
  assert.deepEqual(b.announced, [20, 520]);
});

test('records received before a run breaks off are still announced', async () => {
  const cloud = new FakeDrive(), a = await device(cloud), b = await device(cloud);
  for (const id of ['one', 'two', 'three']) await a.annotate(id);
  await a.sync();
  let downloads = 0;
  cloud.beforeDownload = async () => { b.clock.now += 20; if (++downloads === 3) { cloud.offline = true; cloud.check(); } };
  await assert.rejects(b.sync());
  assert.equal(await b.shown(), 2);
  assert.deepEqual(b.announced, [20, 60]);
});

test('a run that receives nothing announces nothing', async () => {
  const cloud = new FakeDrive(), a = await device(cloud);
  await a.annotate('mark');
  await a.sync();
  assert.deepEqual(a.announced, []);
});
