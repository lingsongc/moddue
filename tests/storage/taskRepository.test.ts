import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notifyChange } from '../../src/shared/data/changeNotifications';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskRepository, type NewTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import type { Database, SqlDriver, SqlValue } from '../../src/shared/data/sqlite/sqlTypes';

import { createDeadline } from '../../src/shared/features/tasks/domain/task';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { ModuleDeletedError } from '../../src/shared/sync/liveRecords';
import { createTestDriver } from '../helpers/sqliteDriver';

async function setup(name = 'tasks-test') {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const repo = createTaskRepository(name, { openDatabase: async () => db });
  return { db, repo };
}

async function saveModule(db: Database, id: string) {
  const academic = createAcademicRepository('tasks-modules', { openDatabase: async () => db });
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  await academic.saveModule({ module: { schemaVersion: 1, id, appDataId: handbook.appDataId, handbookId: 'handbook', code: 'CS2040S', name: null, colour: 'sky' },
    slots: [], removedSlots: [] });
}

const task = (id: string, title = 'Write tutorial answers'): NewTask => ({
  id, title, moduleId: null, category: 'assignment', status: 'pending', deadline: null,
});

test('task list and detail load saved tasks and exclude recoverably deleted tasks', async () => {
  const { repo } = await setup('task-list');
  try {
    await repo.save(task('first'));
    await repo.save(task('second'));
    const first = await repo.load('first');
    assert.ok(first);
    assert.ok(first.createdAt > 0);
    assert.equal(await repo.load('missing'), null);
    await repo.change(first, { kind: 'delete' }, 'delete:first');
    assert.deepEqual((await repo.list()).tasks.map(item => item.record.id), ['second']);
    const deleted = await repo.load('first');
    assert.equal(deleted?.deleted, true);
    await repo.change(deleted!, { kind: 'restore' }, 'restore:first');
    assert.equal((await repo.list()).tasks.length, 2);
  } finally { await repo.close(); }
});

test('a deleted task is restored from its ID, and restoring it again changes nothing', async () => {
  const { repo } = await setup('restore');
  try {
    await repo.save(task('a'));
    await repo.change((await repo.load('a'))!, { kind: 'delete' }, 'delete:a');
    assert.equal((await repo.restore('a')).id, 'a');
    await repo.restore('a');
    assert.equal((await repo.load('a'))!.deleted, false);
    await assert.rejects(repo.restore('missing'));
  } finally { await repo.close(); }
});

test('task changes preserve exact retries and notify automatic sync after a status change', async () => {
  const { repo } = await setup('task-status');
  try {
    await repo.save(task('first'));
    const loaded = await repo.load('first');
    assert.ok(loaded);
    let notifications = 0;
    const unsubscribe = repo.subscribeSaves(() => { notifications += 1; });
    const edit = { kind: 'patch' as const, fields: { status: 'done' } };
    await repo.change(loaded, edit, 'complete:first');
    await repo.change(loaded, edit, 'complete:first');
    assert.equal((await repo.load('first'))?.record.status, 'done');
    assert.equal((await repo.load('first'))?.createdAt, loaded.createdAt);
    assert.equal(notifications, 2);
    unsubscribe();
  } finally { await repo.close(); }
});

test('lists include General and the open Handbook modules, and refresh their labels after an edit', async () => {
  const { db, repo } = await setup('task-handbook');
  const academic = createAcademicRepository('task-handbook', { openDatabase: async () => db });
  try {
    const draft = { name: 'Sample', educationLevel: 'university' as const, studyYear: 2, academicPeriod: 'semester-1' as const,
      academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null, teachingPeriod: null, specialWeeks: [] };
    const first = await academic.saveHandbook({ ...draft, id: 'first' }, 'timetable-first');
    const saved = await academic.saveModule({ module: { schemaVersion: 1, appDataId: first.handbook.appDataId,
      id: 'module-first', handbookId: 'first', code: 'CS2040S', name: null, colour: 'sky' }, slots: [], removedSlots: [] });
    await repo.save(task('general'));
    await repo.save({ ...task('linked'), moduleId: 'module-first' });
    assert.equal((await repo.list()).tasks.length, 2);
    assert.equal((await repo.list()).modules[0].code, 'CS2040S');
    await academic.saveModule({ module: { ...saved.module, record: { ...saved.module.record, code: 'CS2100' } }, slots: [], removedSlots: [] });
    assert.equal((await repo.list()).modules[0].code, 'CS2100');
    await academic.saveHandbook({ ...draft, id: 'second' }, 'timetable-second');
    assert.deepEqual((await repo.list()).tasks.map(task => task.record.id), ['general']);
    await academic.switchHandbook('first');
    assert.equal((await repo.list()).tasks.length, 2);
  } finally { await repo.close(); }
});

function createLifecycleDatabase(options: { closeFailures?: number; rollbackFailures?: number } = {}) {
  const raw = createTestDriver();
  let closeFailures = options.closeFailures ?? 0;
  let rollbackFailures = options.rollbackFailures ?? 0;
  let closeAttempts = 0;
  let transactionOpen = false;
  const driver: SqlDriver = {
    async execute(sql: string, params: readonly SqlValue[] = []): Promise<void> {
      const normalizedSql = sql.trim().toUpperCase();
      if (normalizedSql === 'BEGIN IMMEDIATE') transactionOpen = true;
      if (normalizedSql === 'ROLLBACK' && rollbackFailures > 0) {
        rollbackFailures -= 1;
        throw new Error('injected rollback failure');
      }
      await raw.execute(sql, params);
      if (normalizedSql === 'ROLLBACK' || normalizedSql === 'COMMIT') transactionOpen = false;
    },
    query(sql: string, params: readonly SqlValue[] = []) {
      return raw.query(sql, params);
    },
    async close(): Promise<void> {
      closeAttempts += 1;
      if (closeFailures > 0) {
        closeFailures -= 1;
        throw new Error('injected close failure');
      }
      if (transactionOpen) {
        await raw.execute('ROLLBACK');
        transactionOpen = false;
      }
      await raw.close();
    },
  };
  return {
    database: createDatabase(driver),
    get closeAttempts() { return closeAttempts; },
    async closeRaw(): Promise<void> { try { await raw.close(); } catch { /* Already closed by the wrapper. */ } },
  };
}

test('save commits native state, view, upload and create receipt atomically', async () => {
  const { db, repo } = await setup();
  try {
    const saved = await repo.save(task('task-a', '  Write tutorial answers  '));
    assert.equal(saved.title, 'Write tutorial answers');
    for (const table of ['sync_record_documents', 'sync_record_views', 'sync_record_uploads', 'sync_record_receipts']) {
      assert.equal((await db.query('SELECT * FROM ' + table)).length, 1);
    }
    const [receipt] = await db.query('SELECT result FROM sync_record_receipts');
    assert.deepEqual(JSON.parse(String(receipt.result)).record, saved);
  } finally { await repo.close(); }
});

test('complete deadline round-trips through the native projection and canonical retry', async () => {
  const { db, repo } = await setup();
  await saveModule(db, 'module-1');
  try {
    const deadline = createDeadline('2026-11-17', '23:59', 'Asia/Singapore');
    const input = { ...task('deadline'), moduleId: 'module-1', category: 'quiz', status: 'ongoing' as const, deadline };
    const saved = await repo.save(input);
    const [view] = await db.query("SELECT record_json FROM sync_record_views WHERE entity_type = 'task'");
    const { moduleId, category, status, deadline: stored } = JSON.parse(String(view.record_json));
    assert.deepEqual({ moduleId, category, status, deadline: stored }, { moduleId: 'module-1', category: 'quiz', status: 'ongoing', deadline });
    assert.deepEqual(saved.deadline, deadline);
    assert.deepEqual(await repo.save({ ...input, deadline: { enteredTime: deadline.enteredTime, enteredDate: deadline.enteredDate, originalTimezone: deadline.originalTimezone, instant: deadline.instant } }), saved);
  } finally { await repo.close(); }
});

test('a task can’t be created in a module this device doesn’t have', async () => {
  const { db, repo } = await setup();
  try {
    await assert.rejects(repo.save({ ...task('stray'), moduleId: 'missing' }), ModuleDeletedError);
    assert.equal((await db.query('SELECT entity_id FROM sync_record_views')).length, 0);
  } finally { await repo.close(); }
});

test('invalid records are rejected before anything is written', async () => {
  const { db, repo } = await setup();
  const deadline = createDeadline('2026-11-17', '23:59', 'Asia/Singapore');
  await assert.rejects(repo.save(task('blank', '   ')), /title/);
  await assert.rejects(repo.save({ ...task('bad-status'), status: 'completed' as never }), /status/);
  await assert.rejects(repo.save({ ...task('bad-category'), category: ' ' }), /type/);
  await assert.rejects(repo.save({ ...task('bad-module'), moduleId: '' }), /module/);
  await assert.rejects(repo.save({ ...task('bad-deadline'), deadline: { ...deadline, instant: '2026-11-17T23:59:00Z' } }), /deadline/);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_views')).length, 0);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_uploads')).length, 0);
  await repo.close();
});

test('exact repeated save is idempotent after an ambiguous commit acknowledgement', async () => {
  const { repo, db } = await setup();
  const first = await repo.save(task('repeat'));
  assert.deepEqual(await repo.save(task('repeat')), first);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_views')).length, 1);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_uploads')).length, 1);
  await repo.close();
});

test('same task id with different content is rejected without changing saved work', async () => {
  const { repo, db } = await setup();
  await repo.save(task('conflict'));
  await assert.rejects(repo.save(task('conflict', 'Different title')), /intent|conflict|match|already/i);
  assert.equal((await db.query("SELECT json_extract(record_json, '$.title') AS title FROM sync_record_views"))[0].title, 'Write tutorial answers');
  await repo.close();
});

test('upload-candidate failure rolls back the task and a retry succeeds', async () => {
  const { repo, db } = await setup();
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_record_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  await assert.rejects(repo.save(task('retry')));
  assert.equal((await db.query('SELECT entity_id FROM sync_record_views')).length, 0);
  await db.execute('DROP TRIGGER reject_pending');
  assert.equal((await repo.save(task('retry'))).id, 'retry');
  assert.equal(await repo.count(), 1);
  await repo.close();
});

test('concurrent distinct saves preserve both native task saves', async () => {
  const { repo, db } = await setup();
  const saved = await Promise.all([repo.save(task('one')), repo.save(task('two'))]);
  assert.deepEqual(saved.map(record => record.id), ['one', 'two']);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_views')).length, 2);
  assert.equal((await db.query('SELECT entity_id FROM sync_record_uploads')).length, 2);
  await repo.close();
});

test('listeners are notified only after a committed change', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_record_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  await assert.rejects(repo.save(task('failed')));
  assert.equal(notifications, 0);
  await db.execute('DROP TRIGGER reject_pending');
  await repo.save(task('committed'));
  assert.equal(notifications, 1);
  unsubscribe();
  await repo.save(task('after-unsubscribe'));
  assert.equal(notifications, 1);
  await repo.close();
});

test('startup failure drops its rejected promise and retries with a fresh database', async () => {
  let attempts = 0;
  const databases = [createDatabase(createTestDriver()), createDatabase(createTestDriver())];
  await Promise.all(databases.map(database => migrateDatabase(database)));
  const repo = createTaskRepository('retry-startup', {
    openDatabase: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('storage temporarily unavailable');
      return databases[1];
    },
  });
  await assert.rejects(repo.count(), /temporarily unavailable/);
  assert.equal((await repo.save(task('startup-retry'))).id, 'startup-retry');
  assert.equal(attempts, 2);
  await repo.close();
  await databases[0].close();
});

test('explicit repository close retains the handle and retries a failed close', async () => {
  const lifecycle = createLifecycleDatabase({ closeFailures: 1 });
  await migrateDatabase(lifecycle.database);
  const repo = createTaskRepository('close-retry', {
    openDatabase: async () => lifecycle.database,
  });
  await repo.count();
  await assert.rejects(repo.close(), /close failed|injected close/i);
  await repo.close();
  assert.equal(lifecycle.closeAttempts, 2, 'second close must retry the retained database handle');
});

test('poisoned database close is retried before reopening and serving a read', async () => {
  const first = createLifecycleDatabase({ closeFailures: 1, rollbackFailures: 1 });
  await migrateDatabase(first.database);
  await first.database.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_record_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  const second = createDatabase(createTestDriver());
  await migrateDatabase(second);
  let openAttempts = 0;
  const repo = createTaskRepository('poison-close-retry', {
    openDatabase: async () => (++openAttempts === 1 ? first.database : second),
  });

  try {
    await assert.rejects(repo.save(task('poisoned')));
    assert.equal(await repo.count(), 0);
    assert.equal(first.closeAttempts, 2, 'cleanup retries the failed poisoned close');
    assert.equal(openAttempts, 2, 'a fresh connection opens after cleanup succeeds');
  } finally {
    await repo.close();
    await first.closeRaw();
  }
});

test('a mixed save sequence keeps one native document per accepted task and notifies every successful save', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  try {
    const a = await repo.save(task('a'));
    await repo.save(task('b'));
    assert.deepEqual(await repo.save(task('a')), a);
    await assert.rejects(repo.save(task('b', 'Different title')), /intent|conflict/i);
    await repo.save(task('c'));
    assert.equal(await repo.count(), 3);
    assert.equal(notifications, 4, 'three new saves and one exact retry notify; the conflict does not');
    assert.deepEqual(await db.query("SELECT entity_id AS id, json_extract(record_json, '$.title') AS title FROM sync_record_views ORDER BY entity_id"), [
      { id: 'a', title: 'Write tutorial answers' },
      { id: 'b', title: 'Write tutorial answers' },
      { id: 'c', title: 'Write tutorial answers' },
    ]);
    const operations = await db.query('SELECT entity_id AS task_id FROM sync_record_uploads ORDER BY entity_id');
    assert.deepEqual(operations, ['a', 'b', 'c'].map(task_id => ({ task_id })));
  } finally {
    unsubscribe();
    await repo.close();
  }
});

test('save listeners hear saves made on this page but not changes announced from elsewhere', async () => {
  const { repo } = await setup('tasks-save-listeners');
  let saves = 0;
  const unsubscribe = repo.subscribeSaves(() => { saves += 1; });
  await repo.save(task('listened'));
  notifyChange('tasks-save-listeners', 'tasks');
  assert.equal(saves, 1);
  unsubscribe();
  await repo.save(task('unlistened'));
  assert.equal(saves, 1);
  await repo.close();
});

test('a task without a description keeps none when another field changes', async () => {
  const { repo } = await setup('task-description');
  try {
    await repo.save(task('a'));
    const saved = await repo.change((await repo.load('a'))!, { kind: 'patch', fields: { title: 'New' } }, 'edit:a');
    assert.equal(saved.title, 'New');
    assert.equal('description' in saved, false);
    const described = await repo.change((await repo.load('a'))!, { kind: 'patch', fields: { description: 'Line 1\nLine 2' } }, 'describe:a');
    assert.equal(described.description, 'Line 1\nLine 2');
    const cleared = await repo.change((await repo.load('a'))!, { kind: 'patch', fields: { description: null } }, 'clear:a');
    assert.equal(cleared.description, null);
  } finally { await repo.close(); }
});
