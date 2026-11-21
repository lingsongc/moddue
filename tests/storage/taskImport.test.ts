import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/data/sqlite/database';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { importLegacyTasks, type LegacyTaskData } from '../../src/data/sqlite/importLegacyTasks';
import { subscribeToChanges } from '../../src/data/changes';
import { createTestDriver } from './sqliteTestDriver';

const task = (id: string, title: string, createdAt = '2026-11-21T00:00:00.000Z') => ({ id, title, createdAt });
const dataset = (tasks: LegacyTaskData['tasks']): LegacyTaskData => ({
  tasks,
  pendingOperations: tasks.map(record => ({ id: record.id, type: 'create-task', task: record })),
});

async function setup() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  return db;
}

test('imports exact tasks and matching queued operations, records marker, and is idempotent', async () => {
  const db = await setup();
  const source = dataset([task('legacy-a', '  Preserve title  '), task('legacy-b', 'Second task', '2026-11-22T03:04:05.000Z')]);
  const snapshot = structuredClone(source);
  let reads = 0;
  const read = async () => { reads += 1; return source; };
  assert.equal(await importLegacyTasks(db, read), true);
  assert.equal(await importLegacyTasks(db, read), false);
  assert.equal(reads, 1, 'the marker prevents reopening an already imported source');
  assert.deepEqual(await db.query('SELECT id, title, created_at FROM tasks ORDER BY id'), [
    { id: 'legacy-a', title: '  Preserve title  ', created_at: '2026-11-21T00:00:00.000Z' },
    { id: 'legacy-b', title: 'Second task', created_at: '2026-11-22T03:04:05.000Z' },
  ]);
  assert.equal((await db.query('SELECT id FROM pending_operations')).length, 2);
  assert.deepEqual(await db.query('SELECT key, value FROM local_metadata'), [
    { key: 'legacy-task-prototype-v1', value: 'complete' },
  ]);
  assert.deepEqual(source, snapshot, 'the legacy source is not modified');
  await db.close();
});

test('missing, orphaned, mismatched, duplicate, and invalid legacy records reject without partial import', async (t) => {
  const valid = dataset([task('source-task', 'Task')]);
  const invalid: Array<[string, LegacyTaskData]> = [
    ['missing outbox', { tasks: valid.tasks, pendingOperations: [] }],
    ['orphan outbox', { tasks: [], pendingOperations: valid.pendingOperations }],
    ['mismatched id', { tasks: valid.tasks, pendingOperations: [{ ...valid.pendingOperations[0], id: 'other' }] }],
    ['duplicate task', { tasks: [...valid.tasks, ...valid.tasks], pendingOperations: valid.pendingOperations }],
    ['invalid timestamp', dataset([task('bad-date', 'Task', 'no date')])],
  ];
  for (const [label, source] of invalid) {
    await t.test(label, async () => {
      const db = await setup();
      await assert.rejects(importLegacyTasks(db, async () => source));
      assert.equal((await db.query('SELECT id FROM tasks')).length, 0);
      assert.equal((await db.query('SELECT id FROM pending_operations')).length, 0);
      assert.equal((await db.query('SELECT key FROM local_metadata')).length, 0);
      await db.close();
    });
  }
});

test('task and outbox ID collisions reject rather than silently adopting unrelated rows', async () => {
  const db = await setup();
  await db.execute('INSERT INTO tasks (id, title, created_at) VALUES (?, ?, ?)', ['collision', 'Different local record', task('x', 'x').createdAt]);
  await assert.rejects(importLegacyTasks(db, async () => dataset([task('collision', 'Task')])), /collision|conflict|exists/i);
  assert.equal((await db.query('SELECT title FROM tasks'))[0].title, 'Different local record');
  await db.close();
});

test('failed import transaction rolls back rows and marker so a retry can import', async () => {
  const db = await setup();
  const source = dataset([task('retry-import', 'Task')]);
  await db.execute("CREATE TRIGGER reject_import BEFORE INSERT ON pending_operations BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  await assert.rejects(importLegacyTasks(db, async () => source));
  assert.equal((await db.query('SELECT id FROM tasks')).length, 0);
  assert.equal((await db.query('SELECT key FROM local_metadata')).length, 0);
  await db.execute('DROP TRIGGER reject_import');
  assert.equal(await importLegacyTasks(db, async () => source), true);
  await db.close();
});

test('invalid durable import marker fails visibly', async () => {
  const db = await setup();
  await db.execute('INSERT INTO local_metadata (key, value) VALUES (?, ?)', ['legacy-task-prototype-v1', 'unknown']);
  await assert.rejects(importLegacyTasks(db, async () => dataset([task('a', 'Task')])), /marker|import/i);
  await db.close();
});

test('successful legacy import notifies local task subscribers after commit', async () => {
  const db = await setup();
  const source = dataset([task('notified', 'Task')]);
  let notifications = 0;
  const unsubscribe = subscribeToChanges('import-notify-test', () => { notifications += 1; });
  assert.equal(await importLegacyTasks(db, async () => source, 'import-notify-test'), true);
  assert.equal(notifications, 1);
  unsubscribe();
  await db.close();
});
