import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { createTaskRepository } from '../../src/features/tasks/data-access/taskRepository';
import { createTaskDocumentStore } from '../../src/sync/taskDocumentStore';
import { createTaskDocument, saveTaskDocument } from '../../src/sync/taskDocument';
import { createManualTaskSync } from '../../src/sync/drive/manualTaskSync';
import { encodeTaskSnapshot } from '../../src/sync/drive/taskSnapshot';
import { harnessSnapshotLimits } from '../helpers/driveLimits';
import { createDriveTransport, DriveTransportError, transportMarker, type DriveScope, type DriveTransport } from '../../src/sync/drive/driveTransport';
import { openTestDatabase } from './sqliteDriver';
import { task } from './taskDocumentFixtures';

const scope: DriveScope = { accountSub: 'account-a', appDataId: task.appDataId, generation: 1 };
const draft = (id: string) => ({ id, title: id, moduleId: null, category: 'assignment', status: 'pending' as const, deadline: null, createdAt: '2026-12-04T00:00:00Z' });

class FakeDrive implements DriveTransport {
  accountSub = scope.accountSub;
  objects = new Map<string, { body: string; scope: DriveScope }>();
  events: { id: string; removed: boolean }[] = [];
  creates: string[] = [];
  downloads = 0;
  ids = 0;
  offline = false;
  loseReply = false;
  pageSize = 1;
  afterCreate?: () => Promise<void>;
  beforeDownload?: () => Promise<void>;
  check() { if (this.offline) throw new DriveTransportError(0); }
  async generateId() { this.check(); return `file-${++this.ids}`; }
  async create(id: string, source: DriveScope, body: string) {
    this.check(); this.creates.push(id);
    if (this.objects.has(id)) throw new DriveTransportError(409);
    this.objects.set(id, { body, scope: source }); this.events.push({ id, removed: false });
    await this.afterCreate?.();
    if (this.loseReply) { this.loseReply = false; this.offline = true; throw new DriveTransportError(0); }
  }
  async metadata(id: string) {
    this.check(); const item = this.objects.get(id);
    if (!item) throw new DriveTransportError(404);
    return { properties: { moddueTransport: transportMarker, appDataId: item.scope.appDataId, generation: String(item.scope.generation) }, size: new TextEncoder().encode(item.body).length };
  }
  async download(id: string) { this.check(); this.downloads++; await this.beforeDownload?.(); return this.objects.get(id)!.body; }
  async startCursor() { this.check(); return `c${this.events.length}`; }
  async list(source: DriveScope, token?: string) {
    this.check(); const all = [...this.objects].filter(([, value]) => value.scope.appDataId === source.appDataId && value.scope.generation === source.generation).map(([id]) => id);
    const offset = Number(token?.slice(1) ?? 0), end = offset + this.pageSize;
    return { files: all.slice(offset, end), next: end < all.length ? `l${end}` : null };
  }
  async changes(token: string) {
    this.check(); const offset = Number(token.slice(1)), end = Math.min(offset + this.pageSize, this.events.length);
    return { files: this.events.slice(offset, end), next: end < this.events.length ? `c${end}` : null, cursor: end < this.events.length ? null : `c${end}` };
  }
}

async function replica(name: string, file = ':memory:') {
  const database = openTestDatabase(file);
  await migrateDatabase(database);
  await database.execute('UPDATE app_data SET id=?,generation=1', [scope.appDataId]);
  const tasks = await createTaskDocumentStore(database, scope);
  const repository = createTaskRepository(name, { openDatabase: async () => database });
  let notifications = 0;
  return { database, tasks, repository, get notifications() { return notifications; },
    runner(transport: DriveTransport, source = scope) { return createManualTaskSync({ database, tasks, transport, scope: source, limits: harnessSnapshotLimits, onRemoteCommit: () => { notifications++; } }); } };
}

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

test('lost upload reply survives reopen and reuses the exact file ID and bytes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-drive-')), file = join(dir, 'a.sqlite');
  let a = await replica('restart-a', file); const cloud = new FakeDrive();
  try {
    await a.repository.save(draft('durable')); cloud.loseReply = true;
    await assert.rejects((await a.runner(cloud)).sync());
    const rows = await a.database.query('SELECT file_id,body FROM drive_task_publications');
    assert.equal(rows.length, 1); assert.equal((await a.tasks.pending()).length, 1);
    await a.repository.close(); a = await replica('restart-a', file); cloud.offline = false;
    await (await a.runner(cloud)).sync();
    assert.deepEqual(cloud.creates, ['file-1', 'file-1']);
    assert.equal(cloud.objects.get('file-1')!.body, rows[0].body);
    assert.equal((await a.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); await rm(dir, { recursive: true, force: true }); }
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

test('failed native application leaves a durable inbox and replayable cursor, not a skipped task', async () => {
  const a = await replica('source'), b = await replica('receiver'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('incoming')); await (await a.runner(cloud)).sync();
    await b.database.execute("CREATE TRIGGER reject_receive BEFORE INSERT ON sync_task_views BEGIN SELECT RAISE(ABORT, 'storage full'); END");
    await assert.rejects((await b.runner(cloud)).sync());
    assert.equal(await b.repository.count(), 0);
    const [inbox] = await b.database.query('SELECT classification,body FROM drive_task_inbox');
    assert.equal(inbox.classification, 'downloaded'); assert.ok(inbox.body);
    await b.database.execute('DROP TRIGGER reject_receive');
    cloud.beforeDownload = async () => { throw new Error('must use durable inbox'); };
    await (await b.runner(cloud)).sync();
    assert.equal(await b.repository.count(), 1); assert.equal((await b.tasks.pending()).length, 0);
  } finally { await a.repository.close(); await a.database.close(); await b.repository.close(); await b.database.close(); }
});

test('invalid, unsupported, oversized and unrelated roots are quarantined without changing trusted work', async () => {
  const a = await replica('quarantine'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('task-a'));
    const ar = await a.runner(cloud); await ar.sync();
    const before = (await a.tasks.read('task-a'))!.view;
    for (const [id, body] of [
      ['bad-json', '{'], ['future', JSON.stringify({ version: 2 })], ['oversize', 'x'.repeat(harnessSnapshotLimits.envelopeBytes + 1)],
      ['unrelated', await encodeTaskSnapshot('unrelated', scope, task.id, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits)],
    ]) { cloud.objects.set(id, { body, scope }); cloud.events.push({ id, removed: false }); }
    const report = await ar.sync();
    assert.equal(report.attention, 4); assert.deepEqual((await a.tasks.read('task-a'))!.view, before);
    const states = await a.database.query("SELECT classification FROM drive_task_inbox WHERE classification NOT IN ('accepted','ignored') ORDER BY classification");
    assert.deepEqual(states.map(row => row.classification), ['incompatible', 'invalid', 'oversize', 'unsupported']);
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

test('a failed publication acknowledgement rolls back its success marker and retries the same immutable object', async () => {
  const a = await replica('ack-rollback'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('ack-task'));
    await a.database.execute("CREATE TRIGGER fail_ack BEFORE DELETE ON sync_task_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
    await assert.rejects((await a.runner(cloud)).sync());
    assert.equal((await a.database.query('SELECT published FROM drive_task_publications'))[0].published, 0);
    assert.equal((await a.tasks.pending()).length, 1);
    await a.database.execute('DROP TRIGGER fail_ack');
    await (await a.runner(cloud)).sync();
    assert.deepEqual(cloud.creates, ['file-1', 'file-1']);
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
        const body = await encodeTaskSnapshot('racing-file', scope, task.id, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits);
        cloud.objects.set('racing-file', { body, scope }); cloud.events.push({ id: 'racing-file', removed: false });
      }
      return page;
    };
    const runner = await a.runner(cloud);
    await runner.sync(); assert.equal(await a.repository.count(), 1);
    const before = await a.database.query('SELECT progress_json FROM drive_task_bindings');
    cloud.changes = async () => { throw new DriveTransportError(410); };
    await assert.rejects(runner.sync(), /recovery/i);
    assert.equal(await a.repository.count(), 1);
    assert.deepEqual(await a.database.query('SELECT progress_json FROM drive_task_bindings'), before);
  } finally { await a.repository.close(); await a.database.close(); }
});

test('a colliding file ID with different bytes is never acknowledged', async () => {
  const a = await replica('file-collision'), cloud = new FakeDrive();
  try {
    await a.repository.save(draft('original'));
    cloud.afterCreate = async () => {
      cloud.afterCreate = undefined;
      const file = cloud.objects.get('file-1')!;
      file.body = file.body.replace('original', 'tampered');
      throw new DriveTransportError(409);
    };
    await assert.rejects((await a.runner(cloud)).sync(), /differ|mismatch/i);
    assert.equal((await a.tasks.pending()).length, 1);
    assert.equal((await a.tasks.read('original'))!.view.record.title, 'original');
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

test('invalid UTF-8 is durably quarantined and does not pin discovery ahead of a valid task', async () => {
  const a = await replica('utf8'), cloud = new FakeDrive();
  try {
    const malformed = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
      fetch: async url => String(url).includes('userinfo') ? Response.json({ sub: scope.accountSub, email_verified: true }) : new Response(Uint8Array.of(255)),
    });
    const download = cloud.download.bind(cloud);
    cloud.download = id => id === 'bad-utf8' ? malformed.download(id, 100) : download(id);
    cloud.objects.set('bad-utf8', { body: 'x', scope });
    cloud.objects.set('valid', { body: await encodeTaskSnapshot('valid', scope, task.id, saveTaskDocument(createTaskDocument(task)), harnessSnapshotLimits), scope });
    const report = await (await a.runner(cloud)).sync();
    assert.equal(report.attention, 1); assert.equal(await a.repository.count(), 1);
    assert.deepEqual(await a.database.query("SELECT file_id,classification FROM drive_task_inbox WHERE classification='invalid'"), [{ file_id: 'bad-utf8', classification: 'invalid' }]);
  } finally { await a.repository.close(); await a.database.close(); }
});
