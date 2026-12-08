import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskRepository } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { createTaskDocumentStore } from '../helpers/taskDocuments';
import { createTaskDocument, saveTaskDocument } from '../helpers/taskDocuments';
import { createManualRecordSync } from '../../src/shared/sync/drive/manualRecordSync';
import { encodeRecordSnapshot } from '../../src/shared/sync/drive/recordSnapshot';
import { harnessSnapshotLimits } from '../helpers/driveLimits';
import { createDriveTransport, DriveTransportError, transportMarker, type DriveScope, type DriveTransport } from '../../src/shared/sync/drive/driveTransport';
import { openTestDatabase } from '../helpers/sqliteDriver';
import { FakeDrive } from '../helpers/fakeDrive';
import { task } from './taskDocumentFixtures';

const scope: DriveScope = { accountSub: 'account-a', appDataId: task.appDataId, generation: 1 };
const draft = (id: string) => ({ id, title: id, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null });

async function replica(name: string, file = ':memory:') {
  const database = openTestDatabase(file);
  await migrateDatabase(database);
  await database.execute('UPDATE app_data SET id=?,generation=1', [scope.appDataId]);
  const tasks = await createTaskDocumentStore(database, scope);
  const records = await createRecordDocumentStore(database, scope);
  const repository = createTaskRepository(name, { openDatabase: async () => database });
  let notifications = 0;
  return { database, tasks, records, repository, get notifications() { return notifications; },
    runner(transport: DriveTransport, source = scope) { return createManualRecordSync({ database, records, transport, scope: source, limits: harnessSnapshotLimits, onRemoteCommit: () => { notifications++; } }); } };
}

test('academic records sync between replicas in the same run as tasks', async () => {
  const a = await replica('academic-a'), b = await replica('academic-b'), cloud = new FakeDrive();
  try {
    const handbook = {
      schemaVersion: 1 as const, id: 'handbook', appDataId: scope.appDataId, name: 'AY2026/27 · Semester 1', educationLevel: 'university' as const,
      studyYear: 2, academicPeriod: 'semester-1' as const, academicYear: '2026/27', institution: null, programmeOrLevel: null,
      startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
    };
    await a.records.save({ requestId: 'create-handbook', type: 'handbook', id: 'handbook', command: { kind: 'create', record: handbook } });
    await a.repository.save(draft('task-a'));
    await (await a.runner(cloud)).sync(); await (await b.runner(cloud)).sync();
    assert.deepEqual((await b.records.read('handbook', 'handbook'))!.view.record, handbook);
    assert.equal(await b.repository.count(), 1);
    assert.deepEqual((await a.records.pending()).length + (await b.records.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('two valid edits that combine into an invalid record are set aside and sync keeps going', async () => {
  const a = await replica('clash-a'), b = await replica('clash-b'), cloud = new FakeDrive();
  try {
    const handbook = {
      schemaVersion: 1 as const, id: 'handbook', appDataId: scope.appDataId, name: 'AY2026/27 · Semester 1', educationLevel: 'university' as const,
      studyYear: 2, academicPeriod: 'semester-1' as const, academicYear: '2026/27', institution: null, programmeOrLevel: null,
      startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
    };
    await a.records.save({ requestId: 'create-handbook', type: 'handbook', id: 'handbook', command: { kind: 'create', record: handbook } });
    const ar = await a.runner(cloud), br = await b.runner(cloud);
    await ar.sync(); await br.sync();
    const patch = async (side: typeof a, requestId: string, fields: Record<string, unknown>) => side.records.save({
      requestId, type: 'handbook', id: 'handbook',
      command: { kind: 'change', context: (await side.records.read('handbook', 'handbook'))!.bytes, edit: { kind: 'patch', fields } },
    });
    await patch(a, 'later-start', { startDate: '2027-01-05' });
    await patch(b, 'earlier-end', { endDate: '2026-12-01', teachingPeriod: null, specialWeeks: [] });
    await a.repository.save(draft('task-after-clash'));

    await ar.sync();
    const reportB = await br.sync();
    const reportA = await ar.sync();

    assert.equal(reportB.attention, 1); assert.equal(reportA.attention, 1);
    assert.equal(await b.repository.count(), 1, 'other records still arrive');
    assert.equal((await a.records.read('handbook', 'handbook'))!.view.record.startDate, '2027-01-05');
    assert.equal((await b.records.read('handbook', 'handbook'))!.view.record.endDate, '2026-12-01');
    const reasons = await b.database.query('SELECT reason FROM drive_skipped');
    assert.deepEqual(reasons.map(row => row.reason), ['incompatible']);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('a local record over the size limit stays pending while other uploads and discovery carry on', async () => {
  const a = await replica('large-a'), b = await replica('large-b'), cloud = new FakeDrive();
  try {
    await b.repository.save(draft('from-b'));
    await (await b.runner(cloud)).sync();
    await a.repository.save({ ...draft('huge'), title: 'x'.repeat(harnessSnapshotLimits.projectedBytes + 1) });
    await a.repository.save(draft('small'));
    const ar = await a.runner(cloud);

    const first = await ar.sync();
    assert.deepEqual({ published: first.published, applied: first.applied, tooLarge: first.tooLarge, more: first.more },
      { published: 1, applied: 1, tooLarge: 1, more: false });
    assert.deepEqual((await a.records.pending()).map(item => item.id), ['huge']);
    assert.equal(await a.repository.count(), 3);
    assert.equal((await ar.sync()).tooLarge, 1, 'the record stays pending on later runs');
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('a saved listing token Drive rejects restarts the listing once', async () => {
  const a = await replica('relist-a'), b = await replica('relist-b'), cloud = new FakeDrive();
  try {
    await b.repository.save(draft('from-b'));
    await (await b.runner(cloud)).sync();
    const ar = await a.runner(cloud);
    await a.database.execute('UPDATE drive_bindings SET progress_json=?', [JSON.stringify({ phase: 'listing', baseline: 'c0', token: 'stale' })]);
    const list = cloud.list.bind(cloud);
    let rejected = 0;
    cloud.list = async (source, token) => {
      if (token === 'stale') { rejected++; throw new DriveTransportError(400); }
      return list(source, token);
    };
    await ar.sync();
    assert.equal(rejected, 1);
    assert.equal(await a.repository.count(), 1);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('two replicas converge without upload echoes across duplicate, paginated delivery', async () => {
  const a = await replica('a'), b = await replica('b'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('from-a')); await b.repository.save(draft('from-b'));
    const ar = await a.runner(cloud), br = await b.runner(cloud);
    await ar.sync(); await br.sync(); await ar.sync();
    assert.equal(await a.repository.count(), 2); assert.equal(await b.repository.count(), 2);
    assert.equal(cloud.objects.size, 2);
    for (const id of ['from-a', 'from-b']) assert.deepEqual((await a.tasks.read(id))!.view, (await b.tasks.read(id))!.view);
    assert.equal((await a.tasks.pending()).length, 0); assert.equal((await b.tasks.pending()).length, 0);
    cloud.events.push(cloud.events[0], cloud.events[1]);
    await ar.sync(); await br.sync();
    assert.equal(cloud.creates.length, 2); assert.ok(b.notifications > 0);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('a lost upload reply keeps the version pending across reopen, and the duplicate file it leaves merges as a no-op', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-drive-')), file = join(dir, 'a.sqlite');
  let a = await replica('restart-a', file); const b = await replica('restart-b'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('durable')); cloud.loseReply = true;
    await assert.rejects((await a.runner(cloud)).sync());
    assert.equal((await a.tasks.pending()).length, 1);
    await a.repository.close(); a = await replica('restart-a', file); cloud.offline = false;
    await (await a.runner(cloud)).sync();
    assert.deepEqual(cloud.creates, ['file-1', 'file-2']);
    assert.equal((await a.tasks.pending()).length, 0);
    await (await b.runner(cloud)).sync();
    assert.equal(await b.repository.count(), 1); assert.equal((await b.tasks.pending()).length, 0);
    assert.deepEqual((await b.tasks.read('durable'))!.view, (await a.tasks.read('durable'))!.view);
  } finally {
    await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('acknowledging an upload cannot consume an edit made while it was in flight', async () => {
  const a = await replica('during-upload'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('edited'));
    cloud.afterCreate = async () => {
      cloud.afterCreate = undefined;
      await a.tasks.save({ requestId: 'edit', taskId: 'edited', command: { kind: 'change', context: (await a.tasks.read('edited'))!.bytes, edit: { kind: 'patch', fields: { title: 'newer' } } } });
    };
    await (await a.runner(cloud)).sync();
    assert.equal((await a.tasks.pending()).length, 1);
    await (await a.runner(cloud)).sync();
    assert.equal(cloud.objects.size, 2); assert.equal((await a.tasks.pending()).length, 0);
    assert.equal((await a.tasks.read('edited'))!.view.record.title, 'newer');
  } finally { await a.repository.close(); await a.database.close(); }
});

test('a failed local write keeps the sync position, so the next run applies the file instead of skipping it', async () => {
  const a = await replica('source'), b = await replica('receiver'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('incoming')); await (await a.runner(cloud)).sync();
    await b.database.execute("CREATE TRIGGER reject_receive BEFORE INSERT ON sync_record_views BEGIN SELECT RAISE(ABORT, 'storage full'); END");
    await assert.rejects((await b.runner(cloud)).sync());
    assert.equal(await b.repository.count(), 0);
    const [binding] = await b.database.query('SELECT progress_json FROM drive_bindings');
    assert.equal(JSON.parse(String(binding.progress_json)).phase, 'listing');
    assert.deepEqual(await b.database.query('SELECT * FROM drive_skipped'), []);
    await b.database.execute('DROP TRIGGER reject_receive');
    await (await b.runner(cloud)).sync();
    assert.equal(await b.repository.count(), 1); assert.equal((await b.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('a page interrupted partway is read again, and files already applied merge without changes or duplicates', async () => {
  const a = await replica('page-source'), b = await replica('page-receiver'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('first')); await a.repository.save(draft('second')); await (await a.runner(cloud)).sync();
    await b.database.execute("CREATE TRIGGER reject_second BEFORE INSERT ON sync_record_views WHEN NEW.entity_id='second' BEGIN SELECT RAISE(ABORT, 'storage full'); END");
    await assert.rejects((await b.runner(cloud)).sync());
    assert.equal(await b.repository.count(), 1);
    const first = (await b.tasks.read('first'))!.view;
    await b.database.execute('DROP TRIGGER reject_second');
    await (await b.runner(cloud)).sync();
    assert.equal(await b.repository.count(), 2);
    assert.deepEqual((await b.tasks.read('first'))!.view, first);
    assert.equal((await b.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('invalid, unsupported, oversized and unrelated roots are set aside without changing trusted work', async () => {
  const a = await replica('quarantine'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('task-a'));
    const ar = await a.runner(cloud); await ar.sync();
    const before = (await a.tasks.read('task-a'))!.view;
    for (const [id, body] of [
      ['bad-json', '{'], ['future', JSON.stringify({ version: 2 })], ['oversize', 'x'.repeat(harnessSnapshotLimits.envelopeBytes + 1)],
      ['unrelated', await encodeRecordSnapshot('unrelated', scope, { type: 'task', id: task.id }, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits)],
    ]) { cloud.objects.set(id, { body, scope }); cloud.events.push({ id, removed: false }); }
    const report = await ar.sync();
    assert.equal(report.attention, 4); assert.deepEqual((await a.tasks.read('task-a'))!.view, before);
    const states = await a.database.query('SELECT reason FROM drive_skipped ORDER BY reason');
    assert.deepEqual(states.map(row => row.reason), ['incompatible', 'invalid', 'oversize', 'unsupported']);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('account changes and stale in-flight sessions cannot advance or acknowledge another binding', async () => {
  const a = await replica('scope'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('guarded'));
    const old = await a.runner(cloud);
    const other = new FakeDrive(); other.accountSub = 'account-b';
    await assert.rejects(a.runner(other, { ...scope, accountSub: 'account-b' }), /account|bound/i);
    cloud.afterCreate = async () => { cloud.afterCreate = undefined; await a.runner(cloud); };
    await assert.rejects(old.sync(), /session/i);
    assert.equal((await a.tasks.pending()).length, 1);
    await (await a.runner(cloud)).sync(); assert.equal((await a.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('a failed upload acknowledgement keeps the version pending, and the next run uploads it again', async () => {
  const a = await replica('ack-rollback'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('ack-task'));
    await a.database.execute("CREATE TRIGGER fail_ack BEFORE DELETE ON sync_record_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
    await assert.rejects((await a.runner(cloud)).sync());
    assert.equal((await a.tasks.pending()).length, 1);
    await a.database.execute('DROP TRIGGER fail_ack');
    await (await a.runner(cloud)).sync();
    assert.deepEqual(cloud.creates, ['file-1', 'file-2']);
    assert.equal((await a.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('bootstrap replays publications racing its listing, and rejected cursors never reset local data', async () => {
  const a = await replica('bootstrap'), cloud = new FakeDrive();
  try {
    const originalList = cloud.list.bind(cloud);
    let first = true;
    cloud.list = async (source, token) => {
      const page = await originalList(source, token);
      if (first) {
        first = false;
        const body = await encodeRecordSnapshot('racing-file', scope, { type: 'task', id: task.id }, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits);
        cloud.objects.set('racing-file', { body, scope }); cloud.events.push({ id: 'racing-file', removed: false });
      }
      return page;
    };
    const runner = await a.runner(cloud);
    await runner.sync(); assert.equal(await a.repository.count(), 1);
    const before = await a.database.query('SELECT progress_json FROM drive_bindings');
    cloud.changes = async () => { throw new DriveTransportError(410); };
    await assert.rejects(runner.sync(), /recovery/i);
    assert.equal(await a.repository.count(), 1);
    assert.deepEqual(await a.database.query('SELECT progress_json FROM drive_bindings'), before);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('an upload Drive stored with different bytes is never acknowledged', async () => {
  const a = await replica('file-collision'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('original'));
    cloud.afterCreate = async () => {
      cloud.afterCreate = undefined;
      const file = cloud.objects.get('file-1')!;
      file.body = file.body.replace('original', 'tampered');
    };
    await assert.rejects((await a.runner(cloud)).sync(), /differ/);
    assert.equal((await a.tasks.pending()).length, 1);
    assert.equal((await a.tasks.read('original'))!.view.record.title, 'original');
  } finally { await a.repository.close(); await a.database.close(); }
});

test("an upload is checked by Drive's checksum, and by its downloaded bytes only when Drive reports no checksum", async () => {
  for (const checksums of [true, false]) {
    const a = await replica(`checksum-${checksums}`), cloud = new FakeDrive();
    cloud.checksums = checksums;
    try {
      await a.repository.save(draft('checked'));
      cloud.afterCreate = async () => { cloud.afterCreate = undefined; cloud.beforeDownload = async () => { cloud.beforeDownload = undefined; throw new Error('downloaded'); }; };
      // The first download fails: with a checksum it happens in discovery, after the upload was acknowledged.
      await assert.rejects((await a.runner(cloud)).sync(), /downloaded/);
      assert.equal((await a.tasks.pending()).length, checksums ? 0 : 1);
    } finally { await a.repository.close(); await a.database.close(); }
  }
});

test('an upload stored with the same size but different bytes is caught without a checksum too', async () => {
  const a = await replica('collision-no-checksum'), cloud = new FakeDrive();
  cloud.checksums = false;
  try {
    await a.repository.save(draft('original'));
    cloud.afterCreate = async () => {
      cloud.afterCreate = undefined;
      const file = cloud.objects.get('file-1')!;
      file.body = file.body.replace('original', 'tampered');
    };
    await assert.rejects((await a.runner(cloud)).sync(), /differ/);
    assert.equal((await a.tasks.pending()).length, 1);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('remote merges preserve a concurrent local pending edit, and removed files do not delete tasks', async () => {
  const a = await replica('concurrent-a'), b = await replica('concurrent-b'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('shared')); const ar = await a.runner(cloud), br = await b.runner(cloud);
    await ar.sync(); await br.sync();
    const context = (await a.tasks.read('shared'))!.bytes;
    await a.tasks.save({ requestId: 'title', taskId: 'shared', command: { kind: 'change', context, edit: { kind: 'patch', fields: { title: 'Remote title' } } } });
    await ar.sync();
    cloud.beforeDownload = async () => {
      cloud.beforeDownload = undefined;
      await b.tasks.save({ requestId: 'status', taskId: 'shared', command: { kind: 'change', context, edit: { kind: 'patch', fields: { status: 'done' } } } });
    };
    await br.sync();
    assert.equal((await b.tasks.pending()).length, 1);
    await br.sync(); await ar.sync();
    assert.deepEqual((await a.tasks.read('shared'))!.view, (await b.tasks.read('shared'))!.view);
    assert.equal((await b.tasks.read('shared'))!.view.record.title, 'Remote title');
    assert.equal((await b.tasks.read('shared'))!.view.record.status, 'done');
    cloud.events.push({ id: 'file-1', removed: true });
    await br.sync(); assert.equal(await b.repository.count(), 1);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('invalid UTF-8 is set aside and does not pin discovery ahead of a valid task', async () => {
  const a = await replica('utf8'), cloud = new FakeDrive();
  try {
    const malformed = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
      fetch: async url => String(url).includes('userinfo') ? Response.json({ sub: scope.accountSub, email_verified: true }) : new Response(Uint8Array.of(255)),
    });
    const download = cloud.download.bind(cloud);
    cloud.download = id => id === 'bad-utf8' ? malformed.download(id, 100) : download(id);
    cloud.objects.set('bad-utf8', { body: 'x', scope });
    cloud.objects.set('valid', { body: await encodeRecordSnapshot('valid', scope, { type: 'task', id: task.id }, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits), scope });
    const report = await (await a.runner(cloud)).sync();
    assert.equal(report.attention, 1); assert.equal(await a.repository.count(), 1);
    assert.deepEqual(await a.database.query('SELECT file_id,reason FROM drive_skipped'), [{ file_id: 'bad-utf8', reason: 'invalid' }]);
  } finally { await a.repository.close(); await a.database.close(); }
});
