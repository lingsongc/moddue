import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModuleRecord, SlotRecord } from '../../src/shared/features/academic/domain/academicRecords';
import { createRecordDocumentStore, type RecordSaveRequest } from '../../src/shared/sync/recordDocumentStore';
import type { RecordScope } from '../../src/shared/sync/localRecords';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { openTestDatabase } from '../helpers/sqliteDriver';

const scope: RecordScope = { appDataId: 'workspace', generation: 1 };
const module: ModuleRecord = { schemaVersion: 1, id: 'module', appDataId: 'workspace', handbookId: 'handbook', code: 'CS2040S', name: null, colour: 'sky' };
const slot: SlotRecord = {
  schemaVersion: 1, id: 'slot', appDataId: 'workspace', timetableId: 'timetable', moduleId: 'module', weekday: 'MON',
  startTime: '10:00', endTime: '12:00', timezone: 'Asia/Singapore', location: 'LT19', sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' },
};
const createModule: RecordSaveRequest = { requestId: 'create-module', type: 'module', id: module.id, command: { kind: 'create', record: module } };
const createSlot: RecordSaveRequest = { requestId: 'create-slot', type: 'slot', id: slot.id, command: { kind: 'create', record: slot } };
const patch = (requestId: string, context: Uint8Array, fields: Record<string, unknown>): RecordSaveRequest<'module'> =>
  ({ requestId, type: 'module', id: module.id, command: { kind: 'change', context, edit: { kind: 'patch', fields } } });
const tables = ['sync_record_documents', 'sync_record_views', 'sync_record_uploads', 'sync_record_receipts'];
const counts = (db: Database) => Promise.all(tables.map(async table => (await db.query(`SELECT * FROM ${table}`)).length));

async function setup(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'moddue-records-test-'));
  const file = join(dir, 'records.sqlite'), connections: Database[] = [];
  const open = async () => {
    const db = openTestDatabase(file);
    connections.push(db);
    await migrateDatabase(db);
    return { db, store: await createRecordDocumentStore(db, scope) };
  };
  t.after(async () => {
    for (const db of connections) await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  return { open };
}

test('a saved record, its query row, pending upload and receipt survive reopening', async t => {
  const env = await setup(t), { db, store } = await env.open();
  const saved = await store.save(createModule);
  assert.deepEqual(saved.record, module);
  assert.deepEqual(await counts(db), [1, 1, 1, 1]);
  await db.close();
  const reopened = await env.open();
  assert.deepEqual((await reopened.store.read('module', module.id))?.view, saved);
  assert.deepEqual(await reopened.store.save(createModule), saved);
});

test('records are listed by kind and by the parent they belong to', async t => {
  const { store } = await (await setup(t)).open();
  await store.saveAll([createModule, createSlot,
    { requestId: 'other', type: 'module', id: 'other', command: { kind: 'create', record: { ...module, id: 'other', handbookId: 'next' } } }]);
  assert.deepEqual((await store.list('module', 'handbook')).map(view => view.record.id), ['module']);
  assert.deepEqual((await store.list('module')).map(view => view.record.id), ['module', 'other']);
  assert.deepEqual((await store.list('slot', 'timetable')).map(view => view.record.id), ['slot']);
});

test('a record keeps the time it was created through later edits and on another device', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 1) });
  const created = Date.UTC(2026, 11, 1) / 1000;
  const here = await (await setup(t)).open(), there = await (await setup(t)).open();
  await here.store.save(createModule);
  t.mock.timers.setTime(Date.UTC(2026, 11, 20));
  await here.store.save(patch('rename', (await here.store.read('module', module.id))!.bytes, { name: 'Data Structures' }));
  await there.store.merge('module', module.id, (await here.store.read('module', module.id))!.bytes, scope);
  for (const { store } of [here, there]) {
    assert.deepEqual((await store.list('module')).map(view => view.createdAt), [created]);
    assert.equal(await store.creationTime('module', module.id), created);
  }
  assert.equal(await here.store.creationTime('module', 'missing'), 0);
});

test('saving several records commits all of them or none', async t => {
  const { db, store } = await (await setup(t)).open();
  const invalid: RecordSaveRequest = { requestId: 'bad', type: 'slot', id: 'bad', command: { kind: 'create', record: { ...slot, id: 'bad', endTime: '09:00' } } };
  await assert.rejects(store.saveAll([createModule, invalid]));
  assert.deepEqual(await counts(db), [0, 0, 0, 0]);
  await assert.rejects(store.saveAll([createModule, { ...createSlot, requestId: createModule.requestId }]), /repeated/i);
});

test('edits change fields, deletion blocks further edits until restored', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(createModule);
  const context = (await store.read('module', module.id))!.bytes;
  assert.equal((await store.save(patch('rename', context, { name: 'Data Structures' }))).record.name, 'Data Structures');
  const latest = (await store.read('module', module.id))!.bytes;
  const deleted = await store.save({ requestId: 'delete', type: 'module', id: module.id, command: { kind: 'change', context: latest, edit: { kind: 'delete' } } });
  assert.equal(deleted.deleted, true);
  await assert.rejects(store.save(patch('late', latest, { colour: 'rose' })), /deleted/i);
  const restored = await store.save({ requestId: 'restore', type: 'module', id: module.id,
    command: { kind: 'change', context: (await store.read('module', module.id))!.bytes, edit: { kind: 'restore' } } });
  assert.equal(restored.deleted, false);
});

test('edits that break the schema or move a record to another parent are rejected', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(createModule);
  const context = (await store.read('module', module.id))!.bytes;
  await assert.rejects(store.save(patch('parent', context, { handbookId: 'next' })), /edit/i);
  await assert.rejects(store.save(patch('blank', context, { code: null })), /invalid/i);
  await assert.rejects(store.save(patch('unknown', context, { nickname: 'DSA' })), /edit/i);
  assert.deepEqual((await store.read('module', module.id))!.view.record, module);
});

test('edits from the same starting version are kept as conflicts', async t => {
  const env = await setup(t), a = await env.open(), b = await env.open();
  await a.store.save(createModule);
  const context = (await a.store.read('module', module.id))!.bytes;
  await a.store.save(patch('a', context, { colour: 'rose' }));
  await b.store.save(patch('b', context, { colour: 'teal' }));
  assert.deepEqual((await a.store.read('module', module.id))!.view.conflicts.colour, ['rose', 'teal']);
});

test('a retried save returns its receipt, and a request ID cannot be reused for a different change', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(createModule);
  const context = (await store.read('module', module.id))!.bytes;
  const first = await store.save(patch('rename', context, { name: 'First' }));
  await store.save(patch('later', (await store.read('module', module.id))!.bytes, { name: 'Later' }));
  assert.deepEqual(await store.save(patch('rename', context, { name: 'First' })), first);
  assert.equal((await store.read('module', module.id))!.view.record.name, 'Later');
  await assert.rejects(store.save(patch('rename', context, { name: 'Different' })), /request/i);
});

test('an old upload acknowledgement cannot clear newer pending work', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(createModule);
  const old = (await store.pending())[0];
  await store.save(patch('edit', (await store.read('module', module.id))!.bytes, { name: 'Edited' }));
  await store.acknowledge('module', module.id, old.token);
  assert.equal((await store.pending()).length, 1);
  await store.acknowledge('module', module.id, (await store.pending())[0].token);
  assert.deepEqual(await store.pending(), []);
});

test('documents from another dataset or generation are not merged', async t => {
  const { store } = await (await setup(t)).open();
  await store.save(createModule);
  const bytes = (await store.read('module', module.id))!.bytes;
  await assert.rejects(store.merge('module', module.id, bytes, { appDataId: 'workspace', generation: 2 }), /scope/i);
  await assert.rejects(store.merge('module', module.id, bytes, { appDataId: 'other', generation: 1 }), /scope/i);
});
