import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import * as A from '@automerge/automerge';
import { createTaskDocument, loadTaskDocument, saveTaskDocument } from '../helpers/taskDocuments';
import { prepareTaskChange } from '../helpers/taskDocuments';
import { createTaskDocumentStore } from '../helpers/taskDocuments';
import type { RecordScope } from '../../src/shared/sync/localRecords';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { openTestDatabase } from '../helpers/sqliteDriver';
import { deadlineA, task } from './taskDocumentFixtures';

const scope: RecordScope = { appDataId: 'workspace-a', generation: 1 };
const create = { requestId: 'create', taskId: task.id, command: { kind: 'create' as const, record: task } };
const patch = (requestId: string, context: Uint8Array, title: string) => ({
  requestId, taskId: task.id, command: { kind: 'change' as const, context, edit: { kind: 'patch' as const, fields: { title } } },
});
const tables = ['sync_record_documents', 'sync_record_views', 'sync_record_uploads', 'sync_record_receipts'];
async function inspect(db: Database) {
  return Promise.all(tables.map(table => db.query(`SELECT * FROM ${table} ORDER BY rowid`)));
}
async function setup(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-automerge-test-'));
  const file = join(dir, 'tasks.sqlite'), connections: Database[] = [];
  const open = async (before?: (sql: string) => void) => {
    const db = openTestDatabase(file, before);
    connections.push(db);
    await migrateDatabase(db);
    return { db, store: await createTaskDocumentStore(db, scope) };
  };
  t.after(async () => {
    for (const db of connections) await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { file, open };
}

test('atomic native state, query projection, pending work and receipts survive reopen', async t => {
  const env = await setup(t), { db, store } = await env.open();
  const saved = await store.save(create);
  const before = await inspect(db);
  assert.deepEqual(before.map(rows => rows.length), [1, 1, 1, 1]);
  assert.equal(JSON.parse(String(before[1][0].record_json)).title, 'Read chapter');
  assert.equal(before[1][0].deleted, 0);
  await db.close();
  const reopened = await env.open();
  assert.deepEqual((await reopened.store.read(task.id))?.view, saved);
  assert.deepEqual(await inspect(reopened.db), before);
  assert.deepEqual(await reopened.store.save(create), saved);
});

test('ambiguous-success retries return their receipt without overwriting intervening work', async t => {
  const env = await setup(t), { store, db } = await env.open();
  const first = await store.save(create), context = (await store.read(task.id))!.bytes;
  const r = patch('R', context, 'Phone'), resultR = await store.save(r);
  const s = patch('S', (await store.read(task.id))!.bytes, 'Later');
  await store.save(s);
  await db.close();
  const { store: reopened } = await env.open();
  assert.deepEqual(await reopened.save(r), resultR);
  assert.equal((await reopened.read(task.id))!.view.record.title, 'Later');
  assert.equal((await reopened.pending()).length, 1);
  assert.notDeepEqual(resultR.heads, first.heads);
  await assert.rejects(reopened.save({ ...r, command: { ...r.command, edit: { kind: 'patch', fields: { title: 'Different' } } } }), /request/i);
  await assert.rejects(reopened.save({ ...r, command: { ...r.command, context: (await reopened.read(task.id))!.bytes } }), /request/i);
});

test('known deletion blocks a first save without touching its draft; committed retries still work', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(create);
  const context = (await store.read(task.id))!.bytes, request = patch('draft', context, 'Draft');
  const saved = await store.save(patch('earlier', context, 'Earlier'));
  await store.save({ requestId: 'delete', taskId: task.id, command: { kind: 'change', context, edit: { kind: 'delete' } } });
  await assert.rejects(store.save(request), /deleted/i);
  assert.equal(request.command.edit.fields.title, 'Draft');
  assert.deepEqual(request.command.context, context);
  assert.deepEqual(await store.save(patch('earlier', context, 'Earlier')), saved);
  const remote = prepareTaskChange(context, { kind: 'patch', fields: { deadline: null, title: 'Remote' } });
  const merged = await store.merge(task.id, saveTaskDocument(remote), scope);
  assert.equal(merged.deleted, true);
  assert.deepEqual(merged.conflicts.title, ['Earlier', 'Remote']);
});

test('older captured views preserve background conflicts and writes use latest committed state', async t => {
  const env = await setup(t), a = await env.open();
  await a.store.save(create);
  const context = (await a.store.read(task.id))!.bytes, b = await env.open();
  await a.store.save(patch('A', context, 'A'));
  await b.store.save(patch('B', context, 'B'));
  await a.store.save({ requestId: 'status', taskId: task.id, command: { kind: 'change', context, edit: { kind: 'patch', fields: { status: 'done' } } } });
  const view = (await b.store.read(task.id))!.view;
  assert.equal(view.record.status, 'done');
  assert.deepEqual(view.conflicts.title, ['A', 'B']);
});

test('old upload acknowledgements cannot clear newer work; duplicate merges stay acknowledged', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(create);
  const old = (await store.pending())[0], context = (await store.read(task.id))!.bytes;
  await store.save(patch('edit', context, 'Edited'));
  const current = (await store.pending())[0];
  await store.acknowledge(task.id, old.token);
  assert.deepEqual(await store.pending(), [current]);
  await store.acknowledge(task.id, current.token);
  await store.acknowledge(task.id, current.token);
  assert.deepEqual(await store.pending(), []);
  await store.merge(task.id, current.bytes, scope);
  assert.deepEqual(await store.pending(), []);
});

for (const failing of ['INSERT INTO sync_record_views', 'INSERT INTO sync_record_uploads', 'INSERT INTO sync_record_receipts', 'COMMIT']) {
  test(`failure at ${failing} rolls back document, view, queue and receipt`, async t => {
    const env = await setup(t);
    let armed = false;
    const { db, store } = await env.open(sql => { if (armed && sql.startsWith(failing)) throw new Error('disk full'); });
    const empty = await inspect(db);
    armed = true;
    await assert.rejects(store.save(create), /disk full/);
    assert.deepEqual(await inspect(db), empty);
    armed = false;
    await store.save(create);
    const context = (await store.read(task.id))!.bytes, before = await inspect(db);
    armed = true;
    await assert.rejects(store.save(patch('retry', context, 'Retry')), /disk full/);
    assert.deepEqual(await inspect(db), before);
    armed = false;
    assert.equal((await store.save(patch('retry', context, 'Retry'))).record.title, 'Retry');
  });
}

test('dataset, generation, record identity, native roots and invalid inputs are isolated', async t => {
  const env = await setup(t), { store, db } = await env.open();
  await store.save(create);
  const original = await inspect(db), bytes = (await store.read(task.id))!.bytes;
  const future = await createTaskDocumentStore(db, { ...scope, generation: 2 });
  assert.equal(await future.read(task.id), null);
  await assert.rejects(future.merge(task.id, bytes, scope), /scope|generation/i);
  await assert.rejects(store.merge('wrong', bytes, scope), /identity/i);
  await assert.rejects(store.merge(task.id, bytes, { ...scope, appDataId: 'wrong' }), /scope/i);
  await assert.rejects(store.merge(task.id, saveTaskDocument(createTaskDocument(task)), scope), /root/i);
  await assert.rejects(store.merge(task.id, new Uint8Array([1, 2, 3]), scope));
  await assert.rejects(store.save({ ...create, requestId: 'wrong', taskId: 'wrong' }), /identity/i);
  await assert.rejects(store.save({ ...create, requestId: 'unsupported', command: { kind: 'create', record: { ...task, schemaVersion: 2 } } } as never));
  assert.deepEqual(await inspect(db), original);
});

test('a hidden invalid nested deadline cannot enter native storage or SQL projections', async t => {
  const { store, db } = await (await setup(t)).open();
  await store.save({ ...create, command: { kind: 'create', record: { ...task, deadline: deadlineA } } });
  const before = await inspect(db), root = loadTaskDocument((await store.read(task.id))!.bytes);
  const invalid = A.change(A.clone(root, 'aa'), d => { d.deadline!.instant = 'invalid'; });
  const valid = A.change(A.clone(root, 'ff'), d => { d.deadline!.instant = deadlineA.instant; });
  const malformed = A.merge(invalid, valid);
  assert.equal(malformed.deadline!.instant, deadlineA.instant);
  await assert.rejects(store.merge(task.id, A.save(malformed), scope), /deadline|invalid/i);
  assert.deepEqual(await inspect(db), before);
});

function child(file: string, mode: string, extra: string[] = []): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['--import', 'tsx', 'tests/sync/taskDocumentStore.child.ts', file, mode, ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', data => { stderr += data; });
    proc.on('error', reject);
    proc.on('exit', code => code === 0 || code === 73 ? resolve(code) : reject(new Error(stderr)));
  });
}

test('process exit after commit keeps state; exit mid-transaction retains the previous save', async t => {
  const env = await setup(t);
  assert.equal(await child(env.file, 'create'), 0);
  const { store, db } = await env.open(), before = await inspect(db);
  assert.equal((await store.read(task.id))?.view.record.title, 'Read chapter');
  assert.equal(await child(env.file, 'crash'), 73);
  await db.close();
  const reopened = await env.open();
  assert.deepEqual(await inspect(reopened.db), before);
  assert.deepEqual(await reopened.store.save(create), (await reopened.store.read(task.id))!.view);
});

test('two processes saving the same old context preserve both writers through actual SQLite locking', async t => {
  const env = await setup(t), { store } = await env.open();
  await store.save(create);
  const context = Buffer.from((await store.read(task.id))!.bytes).toString('base64');
  await Promise.all([child(env.file, 'title', [context]), child(env.file, 'status', [context])]);
  const view = (await store.read(task.id))!.view;
  assert.equal(view.record.title, 'Child title');
  assert.equal(view.record.status, 'done');
  assert.deepEqual(view.conflicts, {});
});
