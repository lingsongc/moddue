import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/data/sqlite/sqlWrapper';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { createTaskRepository, type NewTask } from '../../src/features/tasks/data-access/taskRepository';
import type { SqlDriver, SqlValue } from '../../src/data/sqlite/sqlTypes';

import { createDeadline } from '../../src/features/tasks/domain/task';
import { createTestDriver } from './sqliteTestDriver';

async function setup(name = 'tasks-test') {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const repo = createTaskRepository(name, { openDatabase: async () => db });
  return { db, repo };
}

const task = (id: string, title = 'Write tutorial answers'): NewTask => ({
  id, title, moduleId: null, category: 'assignment', status: 'pending', deadline: null, createdAt: '2026-11-21T00:00:00.000Z',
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

test('save commits the trimmed task and matching pending operation atomically', async () => {
  const { db, repo } = await setup();
  const [{ id: appDataId }] = await db.query('SELECT id FROM app_data');
  const saved = await repo.save(task('task-a', '  Write tutorial answers  '));
  const expected = {
    schemaVersion: 1, id: 'task-a', appDataId, moduleId: null, title: 'Write tutorial answers',
    category: 'assignment', status: 'pending', deadline: null,
  };
  assert.deepEqual(saved, expected);
  assert.deepEqual(await db.query('SELECT id, app_data_id, module_id, title, category, status, deadline_instant, created_at FROM tasks'), [{
    id: 'task-a', app_data_id: appDataId, module_id: null, title: 'Write tutorial answers', category: 'assignment',
    status: 'pending', deadline_instant: null, created_at: '2026-11-21T00:00:00.000Z',
  }]);
  const operations = await db.query('SELECT id, type, task_json FROM pending_operations');
  assert.equal(operations.length, 1);
  assert.deepEqual(JSON.parse(operations[0].task_json as string), { task: expected, createdAt: '2026-11-21T00:00:00.000Z' });
  await repo.close();
});

test('a deadline, module and status are stored and round-trip through the pending operation', async () => {
  const { db, repo } = await setup();
  const deadline = createDeadline('2026-11-17', '23:59', 'Asia/Singapore');
  const saved = await repo.save({ ...task('with-deadline'), moduleId: 'module-1', category: 'quiz', status: 'ongoing', deadline });
  assert.deepEqual(saved.deadline, deadline);
  assert.deepEqual(await db.query('SELECT module_id, category, status, deadline_instant, deadline_timezone, deadline_date, deadline_time FROM tasks'), [{
    module_id: 'module-1', category: 'quiz', status: 'ongoing', deadline_instant: '2026-11-17T15:59:00Z',
    deadline_timezone: 'Asia/Singapore', deadline_date: '2026-11-17', deadline_time: '23:59',
  }]);
  const [operation] = await db.query('SELECT task_json FROM pending_operations');
  assert.deepEqual(JSON.parse(operation.task_json as string).task, saved);
  // The same deadline supplied with a different key order is still an exact retry.
  const reordered = { enteredTime: deadline.enteredTime, enteredDate: deadline.enteredDate, originalTimezone: deadline.originalTimezone, instant: deadline.instant };
  assert.deepEqual(await repo.save({ ...task('with-deadline'), moduleId: 'module-1', category: 'quiz', status: 'ongoing', deadline: reordered }), saved);
  await repo.close();
});

test('invalid records are rejected before anything is written', async () => {
  const { db, repo } = await setup();
  const deadline = createDeadline('2026-11-17', '23:59', 'Asia/Singapore');
  await assert.rejects(repo.save(task('blank', '   ')), /title/);
  await assert.rejects(repo.save({ ...task('bad-status'), status: 'completed' as never }), /status/);
  await assert.rejects(repo.save({ ...task('bad-category'), category: ' ' }), /type/);
  await assert.rejects(repo.save({ ...task('bad-module'), moduleId: '' }), /module/);
  await assert.rejects(repo.save({ ...task('bad-deadline'), deadline: { ...deadline, instant: '2026-11-17T23:59:00Z' } }), /deadline/);
  assert.equal((await db.query('SELECT id FROM tasks')).length, 0);
  assert.equal((await db.query('SELECT id FROM pending_operations')).length, 0);
  await repo.close();
});

test('exact repeated save is idempotent after an ambiguous commit acknowledgement', async () => {
  const { repo, db } = await setup();
  const first = await repo.save(task('repeat'));
  assert.deepEqual(await repo.save(task('repeat')), first);
  assert.equal((await db.query('SELECT id FROM tasks')).length, 1);
  assert.equal((await db.query('SELECT id FROM pending_operations')).length, 1);
  await repo.close();
});

test('same task id with different content is rejected without changing saved work', async () => {
  const { repo, db } = await setup();
  await repo.save(task('conflict'));
  await assert.rejects(repo.save(task('conflict', 'Different title')), /conflict|match|already/i);
  assert.equal((await db.query('SELECT title FROM tasks'))[0].title, 'Write tutorial answers');
  await repo.close();
});

test('orphan task or pending operation rejects a repeated save', async () => {
  const { repo, db } = await setup();
  await db.execute(
    "INSERT INTO tasks (id, app_data_id, title, category, status, created_at) VALUES (?, 'dataset', ?, 'assignment', 'pending', ?)",
    ['orphan-task', 'Write tutorial answers', task('x').createdAt],
  );
  await assert.rejects(repo.save(task('orphan-task')), /orphan|match|conflict/i);
  await db.execute('DELETE FROM tasks WHERE id = ?', ['orphan-task']);
  await db.execute('INSERT INTO pending_operations (id, type, task_json) VALUES (?, ?, ?)', ['orphan-outbox', 'create-task', JSON.stringify(task('orphan-outbox'))]);
  await assert.rejects(repo.save(task('orphan-outbox')), /orphan|match|conflict/i);
  await repo.close();
});

test('pending-operation failure rolls back the task and a retry succeeds', async () => {
  const { repo, db } = await setup();
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON pending_operations BEGIN SELECT RAISE(ABORT, 'storage full'); END");
  await assert.rejects(repo.save(task('retry')));
  assert.equal((await db.query('SELECT id FROM tasks')).length, 0);
  await db.execute('DROP TRIGGER reject_pending');
  assert.equal((await repo.save(task('retry'))).id, 'retry');
  assert.equal(await repo.count(), 1);
  await repo.close();
});

test('concurrent distinct saves preserve both task/outbox pairs', async () => {
  const { repo, db } = await setup();
  const saved = await Promise.all([repo.save(task('one')), repo.save(task('two'))]);
  assert.deepEqual(saved.map(record => record.id), ['one', 'two']);
  assert.equal((await db.query('SELECT id FROM tasks')).length, 2);
  assert.equal((await db.query('SELECT id FROM pending_operations')).length, 2);
  await repo.close();
});

test('listeners are notified only after a committed change', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  await db.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON pending_operations BEGIN SELECT RAISE(ABORT, 'storage full'); END");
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
  await first.database.execute("CREATE TRIGGER reject_pending BEFORE INSERT ON pending_operations BEGIN SELECT RAISE(ABORT, 'storage full'); END");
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

test('a mixed save sequence keeps one row pair per accepted task and notifies every successful save', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  try {
    const a = await repo.save(task('a'));
    await repo.save(task('b'));
    // An exact retry returns the stored record and notifies, since its first notification may have been lost.
    assert.deepEqual(await repo.save(task('a')), a);
    await assert.rejects(repo.save(task('b', 'Different title')), /conflicts/);
    await assert.rejects(repo.save({ ...task('a'), createdAt: '2026-11-22T00:00:00.000Z' }), /conflicts/);
    await repo.save(task('c'));
    assert.equal(await repo.count(), 3);
    assert.equal(notifications, 4, 'three new saves and one exact retry notify; the two conflicts do not');
    assert.deepEqual(await db.query('SELECT id, title FROM tasks ORDER BY id'), [
      { id: 'a', title: 'Write tutorial answers' },
      { id: 'b', title: 'Write tutorial answers' },
      { id: 'c', title: 'Write tutorial answers' },
    ]);
    const operations = await db.query('SELECT id, type FROM pending_operations ORDER BY id');
    assert.deepEqual(operations, ['a', 'b', 'c'].map(id => ({ id, type: 'create-task' })));
  } finally {
    unsubscribe();
    await repo.close();
  }
});
