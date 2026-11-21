import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/data/sqlite/database';
import { migrateDatabase } from '../../src/data/sqlite/migrations';
import { createTaskRepository } from '../../src/features/tasks/data-access/taskRepository';
import type { SqlDriver, SqlValue } from '../../src/data/sqlite/types';
import { createTestDriver } from './sqliteTestDriver';

async function setup(name = 'tasks-test') {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const repo = createTaskRepository(name, { openDatabase: async () => db, importLegacy: async () => {} });
  return { db, repo };
}

const task = (id: string, title = 'Write tutorial answers') => ({ id, title, createdAt: '2026-11-21T00:00:00.000Z' });

function createLifecycleDatabase(options: { closeFailures?: number; rollbackFailures?: number; probeFailures?: number } = {}) {
  const raw = createTestDriver();
  let closeFailures = options.closeFailures ?? 0;
  let rollbackFailures = options.rollbackFailures ?? 0;
  let probeFailures = options.probeFailures ?? 0;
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
      if (probeFailures > 0 && sql.trim().toUpperCase() === 'SELECT 1') {
        probeFailures -= 1;
        return Promise.reject(new Error('injected probe failure'));
      }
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
  assert.equal(await repo.save(task('task-a', '  Write tutorial answers  ')), 1);
  assert.deepEqual(await db.query('SELECT id, title, created_at FROM tasks'), [
    { id: 'task-a', title: 'Write tutorial answers', created_at: '2026-11-21T00:00:00.000Z' },
  ]);
  const operations = await db.query('SELECT id, type, task_json FROM pending_operations');
  assert.equal(operations.length, 1);
  assert.deepEqual(JSON.parse(operations[0].task_json as string), task('task-a'));
  await repo.close();
});

test('exact repeated save is idempotent after an ambiguous commit acknowledgement', async () => {
  const { repo, db } = await setup();
  assert.equal(await repo.save(task('repeat')), 1);
  assert.equal(await repo.save(task('repeat')), 1);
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
  await db.execute('INSERT INTO tasks (id, title, created_at) VALUES (?, ?, ?)', ['orphan-task', 'Write tutorial answers', task('x').createdAt]);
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
  assert.equal(await repo.save(task('retry')), 1);
  await repo.close();
});

test('concurrent distinct saves preserve both task/outbox pairs', async () => {
  const { repo, db } = await setup();
  assert.deepEqual(await Promise.all([repo.save(task('one')), repo.save(task('two'))]), [1, 2]);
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
    importLegacy: async () => {},
  });
  await assert.rejects(repo.count(), /temporarily unavailable/);
  assert.equal(await repo.save(task('startup-retry')), 1);
  assert.equal(attempts, 2);
  await repo.close();
  await databases[0].close();
});

test('explicit repository close retains the handle and retries a failed close', async () => {
  const lifecycle = createLifecycleDatabase({ closeFailures: 1 });
  await migrateDatabase(lifecycle.database);
  const repo = createTaskRepository('close-retry', {
    openDatabase: async () => lifecycle.database,
    importLegacy: async () => {},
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
    importLegacy: async () => {},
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

test('an import failure that leaves the connection unusable keeps the hard startup path and retries a failed close before reopening', async () => {
  const first = createLifecycleDatabase({ closeFailures: 1, probeFailures: 1 });
  await migrateDatabase(first.database);
  const second = createDatabase(createTestDriver());
  await migrateDatabase(second);
  let openAttempts = 0;
  let importAttempts = 0;
  let closedBeforeReopen = false;
  const repo = createTaskRepository('import-close-retry', {
    openDatabase: async () => {
      openAttempts += 1;
      if (openAttempts === 2) closedBeforeReopen = first.closeAttempts === 2;
      return openAttempts === 1 ? first.database : second;
    },
    importLegacy: async () => {
      importAttempts += 1;
      if (importAttempts === 1) throw new Error('injected import failure');
    },
  });

  try {
    await assert.rejects(repo.count(), /import|startup|close/i);
    assert.equal(await repo.count(), 0);
    assert.equal(first.closeAttempts, 2, 'startup cleanup retries the failed close');
    assert.equal(closedBeforeReopen, true, 'the failed startup connection closes before another is opened');
    assert.equal(importAttempts, 2, 'legacy import is retried after startup failure');
  } finally {
    await repo.close();
    await first.closeRaw();
  }
});

test('an import failure on a usable connection is reported and does not block saves or counts', async () => {
  const lifecycle = createLifecycleDatabase();
  await migrateDatabase(lifecycle.database);
  let openAttempts = 0;
  let importAttempts = 0;
  const reported: unknown[] = [];
  const importError = new Error('injected import failure');
  const repo = createTaskRepository('import-non-blocking', {
    openDatabase: async () => { openAttempts += 1; return lifecycle.database; },
    importLegacy: async () => { importAttempts += 1; throw importError; },
    onImportError: error => { reported.push(error); },
  });
  try {
    assert.equal(await repo.count(), 0);
    assert.equal(await repo.save(task('after-import-failure')), 1);
    assert.equal(await repo.count(), 1);
    assert.equal(openAttempts, 1, 'the connection stays open after the import failure');
    assert.equal(importAttempts, 1, 'the import runs once per open, not on every access');
    assert.deepEqual(reported, [importError]);
    assert.equal(lifecycle.closeAttempts, 0, 'the import failure does not close the database');
  } finally {
    await repo.close();
  }
});

test('a throwing import error reporter does not block startup', async () => {
  const { db } = await setup();
  const repo = createTaskRepository('import-reporter-throws', {
    openDatabase: async () => db,
    importLegacy: async () => { throw new Error('injected import failure'); },
    onImportError: () => { throw new Error('reporter failed'); },
  });
  assert.equal(await repo.save(task('reporter-throws')), 1);
  await repo.close();
});

test('a mixed save sequence keeps one row pair per accepted task and notifies every successful save', async () => {
  const { repo, db } = await setup();
  let notifications = 0;
  const unsubscribe = repo.subscribe(() => { notifications += 1; });
  try {
    assert.equal(await repo.save(task('a')), 1);
    assert.equal(await repo.save(task('b')), 2);
    // An exact retry returns the current count and notifies, since its first notification may have been lost.
    assert.equal(await repo.save(task('a')), 2);
    await assert.rejects(repo.save(task('b', 'Different title')), /conflicts/);
    await assert.rejects(repo.save({ ...task('a'), createdAt: '2026-11-22T00:00:00.000Z' }), /conflicts/);
    assert.equal(await repo.save(task('c')), 3);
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
