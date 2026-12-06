import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notifyChange } from '../../src/shared/data/changeNotifications';
import { createDatabase } from '../../src/shared/data/sqlite/sqlWrapper';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskRepository, type NewTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import type { SqlDriver, SqlValue } from '../../src/shared/data/sqlite/sqlTypes';

import { createDeadline } from '../../src/shared/features/tasks/domain/task';
import { createTestDriver } from '../helpers/sqliteDriver';

async function setup(name = 'tasks-test') {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const repo = createTaskRepository(name, { openDatabase: async () => db });
  return { db, repo };
}

const task = (id: string, title = 'Write tutorial answers'): NewTask => ({
  id, title, moduleId: null, category: 'assignment', status: 'pending', deadline: null,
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
    for (const table of ['sync_task_documents', 'sync_task_views', 'sync_task_uploads', 'sync_task_receipts']) {
      assert.equal((await db.query('SELECT * FROM ' + table)).length, 1);
    }
    const [receipt] = await db.query('SELECT result FROM sync_task_receipts');
    assert.deepEqual(JSON.parse(String(receipt.result)).record, saved);
  } finally { await repo.close(); }
});

test('complete deadline round-trips through the native projection and canonical retry', async () => {
  const { db, repo } = await setup();
  try {
    const deadline = createDeadline('2026-11-17', '23:59', 'Asia/Singapore');
    const input = { ...task('deadline'), moduleId: 'module-1', category: 'quiz', status: 'ongoing' as const, deadline };
    const saved = await repo.save(input);
    const [view] = await db.query('SELECT module_id, category, status, deadline_json FROM sync_task_views');
    assert.deepEqual({ ...view, deadline_json: JSON.parse(String(view.deadline_json)) },
      { module_id: 'module-1', category: 'quiz', status: 'ongoing', deadline_json: deadline });
    assert.deepEqual(saved.deadline, deadline);
    assert.deepEqual(await repo.save({ ...input, deadline: { enteredTime: deadline.enteredTime, enteredDate: deadline.enteredDate, originalTimezone: deadline.originalTimezone, instant: deadline.instant } }), saved);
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
  assert.equal((await db.query('SELECT task_id FROM sync_task_views')).length, 0);
  assert.equal((await db.query('SELECT task_id FROM sync_task_uploads')).length, 0);
  await repo.close();
});

test('exact repeated save is idempotent after an ambiguous commit acknowledgement', async () => {
  const { repo, db } = await setup();
  const first = await repo.save(task('repeat'));
  assert.deepEqual(await repo.save(task('repeat')), first);
  assert.equal((await db.query('SELECT task_id FROM sync_task_views')).length, 1);
  assert.equal((await db.query('SELECT task_id FROM sync_task_uploads')).length, 1);
  await repo.close();
});

test('same task id with different content is rejected without changing saved work', async () => {
  const { repo, db } = await setup();
  await repo.save(task('conflict'));
  await assert.rejects(repo.save(task('conflict', 'Different title')), /intent|conflict|match|already/i);
  assert.equal((await db.query('SELECT title FROM sync_task_views'))[0].title, 'Write tutorial answers');
  await repo.close();
});

test('upload-candidate failure rolls back the task and a retry succeeds', async () => {
  const { repo, db } = await setup();
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_task_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  await assert.rejects(repo.save(task('retry')));
  assert.equal((await db.query('SELECT task_id FROM sync_task_views')).length, 0);
  await db.execute('DROP TRIGGER reject_pending');
  assert.equal((await repo.save(task('retry'))).id, 'retry');
  assert.equal(await repo.count(), 1);
  await repo.close();
});

test('concurrent distinct saves preserve both native task saves', async () => {
  const { repo, db } = await setup();
  const saved = await Promise.all([repo.save(task('one')), repo.save(task('two'))]);
  assert.deepEqual(saved.map(record => record.id), ['one', 'two']);
  assert.equal((await db.query('SELECT task_id FROM sync_task_views')).length, 2);
  assert.equal((await db.query('SELECT task_id FROM sync_task_uploads')).length, 2);
  await repo.close();
});

test('listeners are notified only after a committed change', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_task_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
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

test('poisoned connection close is retried before reopening and serving a read', async () => {
  const first = createLifecycleDatabase({ closeFailures: 1, rollbackFailures: 1 });
  await migrateDatabase(first.database);
  await first.database.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON sync_task_uploads BEGIN SELECT RAISE(ABORT, 'storage full'); END");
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
    assert.deepEqual(await db.query('SELECT task_id AS id, title FROM sync_task_views ORDER BY task_id'), [
      { id: 'a', title: 'Write tutorial answers' },
      { id: 'b', title: 'Write tutorial answers' },
      { id: 'c', title: 'Write tutorial answers' },
    ]);
    const operations = await db.query('SELECT task_id FROM sync_task_uploads ORDER BY task_id');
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

test('pending uploads count saved tasks not yet sent', async () => {
  const { repo } = await setup('tasks-pending-uploads');
  assert.equal(await repo.pendingUploads(), 0);
  await repo.save(task('first'));
  await repo.save(task('second'));
  assert.equal(await repo.pendingUploads(), 2);
  await repo.close();
});
