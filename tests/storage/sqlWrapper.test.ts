import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/sqlWrapper';
import type { SqlDriver, SqlRow, SqlValue } from '../../src/shared/data/sqlite/sqlTypes';
import { createTestDriver } from '../helpers/sqliteDriver';

test('transaction commits its writes and returns the callback result', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');

  const result = await db.transaction(async (tx) => {
    await tx.execute('INSERT INTO records (id) VALUES (?)', ['saved']);
    return 'committed';
  });

  assert.equal(result, 'committed');
  assert.deepEqual(await db.query('SELECT id FROM records'), [{ id: 'saved' }]);
  await db.close();
});

test('transaction callback failure rolls back all writes', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');

  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.execute('INSERT INTO records (id) VALUES (?)', ['unsaved']);
      throw new Error('abort transaction');
    }),
    /abort transaction/,
  );

  assert.deepEqual(await db.query('SELECT id FROM records'), []);
  await db.close();
});

test('queued reads and writes cannot interleave with an awaited transaction', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');
  let releaseTransaction!: () => void;
  const transactionPaused = new Promise<void>((resolve) => {
    releaseTransaction = resolve;
  });
  let signalTransaction!: () => void;
  const transactionStarted = new Promise<void>((resolve) => {
    signalTransaction = resolve;
  });
  const order: string[] = [];

  const transaction = db.transaction(async (tx) => {
    await tx.execute('INSERT INTO events (value) VALUES (?)', ['before']);
    signalTransaction();
    await transactionPaused;
    await tx.execute('INSERT INTO events (value) VALUES (?)', ['after']);
    order.push('transaction-end');
  });
  await transactionStarted;
  const outsideWrite = db.execute('INSERT INTO events (value) VALUES (?)', ['outside']).then(() => {
    order.push('outside-write');
  });
  const outsideRead = db.query('SELECT value FROM events ORDER BY rowid').then((rows) => {
    order.push(`outside-read:${rows.length}`);
    return rows;
  });

  await Promise.resolve();
  assert.deepEqual(order, []);
  releaseTransaction();
  await transaction;
  await outsideWrite;
  assert.deepEqual(await outsideRead, [{ value: 'before' }, { value: 'after' }, { value: 'outside' }]);
  assert.deepEqual(order, ['transaction-end', 'outside-write', 'outside-read:3']);
  await db.close();
});

test('transaction executor serializes concurrent SQL requests', async () => {
  const driver = createDelayedDriver();
  const db = createDatabase(driver);
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');

  await db.transaction(async (tx) => {
    await Promise.all([
      tx.execute('INSERT INTO events (value) VALUES (?)', ['first']),
      tx.execute('INSERT INTO events (value) VALUES (?)', ['second']),
    ]);
  });

  assert.deepEqual(await db.query('SELECT value FROM events ORDER BY rowid'), [{ value: 'first' }, { value: 'second' }]);
  assert.equal(driver.maximumConcurrentCalls(), 1);
  await db.close();
});

test('transaction drains unawaited SQL before committing', async () => {
  const driver = createDelayedDriver({ holdInsert: true });
  const db = createDatabase(driver);
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');

  let transactionSettled = false;
  const transaction = db.transaction(async (tx) => {
    void tx.execute('INSERT INTO events (value) VALUES (?)', ['admitted']);
  }).then(() => {
    transactionSettled = true;
  });
  await driver.waitForInsertStart();
  assert.equal(transactionSettled, false);
  driver.releaseInsert();
  await transaction;

  assert.deepEqual(await db.query('SELECT value FROM events'), [{ value: 'admitted' }]);
  await db.close();
});

test('transaction rolls back an admitted SQL failure even if callback catches it', async () => {
  const driver = createDelayedDriver({ failInsert: true });
  const db = createDatabase(driver);
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');

  await assert.rejects(
    db.transaction(async (tx) => {
      try {
        await tx.execute('INSERT INTO events (value) VALUES (?)', ['must-rollback']);
      } catch { /* swallowed by the callback */ }
    }),
    /injected statement failure/i,
  );
  assert.deepEqual(await db.query('SELECT value FROM events'), []);
  await db.close();
});

test('transaction rolls back an unawaited SQL failure', async () => {
  const driver = createDelayedDriver({ failInsert: true });
  const db = createDatabase(driver);
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');

  await assert.rejects(
    db.transaction(async (tx) => {
      void tx.execute('INSERT INTO events (value) VALUES (?)', ['must-rollback']);
    }),
    /injected statement failure/i,
  );
  assert.deepEqual(await db.query('SELECT value FROM events'), []);
  await db.close();
});

test('transaction executor cannot be used after its transaction settles', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');
  let escaped: { execute(sql: string, params?: readonly SqlValue[]): Promise<void> } | undefined;

  await db.transaction(async (tx) => {
    escaped = tx;
  });

  await assert.rejects(escaped!.execute('INSERT INTO records (id) VALUES (?)', ['late']), /transaction.*closed|scope.*closed/i);
  assert.deepEqual(await db.query('SELECT id FROM records'), []);
  await db.close();
});

test('transaction surfaces a commit failure after rolling back', async () => {
  const driver = createFaultDriver({ failCommit: true });
  const db = createDatabase(driver);
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');

  await assert.rejects(db.transaction((tx) => tx.execute('INSERT INTO records (id) VALUES (?)', ['not-committed'])), /commit failed/);
  assert.deepEqual(await db.query('SELECT id FROM records'), []);
  await db.close();
});

test('rollback failure poisons the connection until it is closed', async () => {
  const db = createDatabase(createFaultDriver({ failRollback: true }));
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');

  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.execute('INSERT INTO records (id) VALUES (?)', ['uncertain']);
      throw new Error('callback failed');
    }),
    /rollback failed/i,
  );
  await assert.rejects(db.query('SELECT id FROM records'), /poison|rollback/i);
  await db.close();
});

test('a transaction SQLite already rolled back reports its own error and leaves the connection usable', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE records (id TEXT PRIMARY KEY)');

  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.execute('INSERT INTO records (id) VALUES (?)', ['rolled-back']);
      await tx.execute('ROLLBACK');
      throw new Error('database or disk is full');
    }),
    /database or disk is full/,
  );
  assert.deepEqual(await db.query('SELECT id FROM records'), []);
  await db.close();
});

test('close waits for queued work and rejects later operations', async () => {
  const db = createDatabase(createTestDriver());
  await db.execute('CREATE TABLE events (value TEXT NOT NULL)');
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const startedPromise = new Promise<void>((resolve) => {
    started = resolve;
  });
  const transaction = db.transaction(async (tx) => {
    started();
    await waiting;
    await tx.execute('INSERT INTO events (value) VALUES (?)', ['before-close']);
  });
  await startedPromise;
  const queuedWrite = db.execute('INSERT INTO events (value) VALUES (?)', ['queued-before-close']);
  const close = db.close();
  release();
  await transaction;
  await queuedWrite;
  await close;

  await assert.rejects(db.query('SELECT value FROM events'), /closed/i);
});

test('close can be retried after the driver reports a close failure', async () => {
  const driver = createFlakyCloseDriver();
  const db = createDatabase(driver);

  await assert.rejects(db.close(), /injected close failure/i);
  await assert.rejects(db.query('SELECT 1'), /closed/i);
  await assert.rejects(db.execute('SELECT 1'), /closed/i);
  await db.close();
  assert.equal(driver.closeCalls(), 2);
  await assert.rejects(db.query('SELECT 1'), /closed/i);
});

function createDelayedDriver(options: { failInsert?: boolean; holdInsert?: boolean } = {}): SqlDriver & {
  maximumConcurrentCalls: () => number;
  waitForInsertStart: () => Promise<void>;
  releaseInsert: () => void;
} {
  const real = createTestDriver();
  let activeCalls = 0;
  let maximumActiveCalls = 0;
  let signalInsertStart!: () => void;
  let releaseInsert!: () => void;
  const insertStarted = new Promise<void>((resolve) => {
    signalInsertStart = resolve;
  });
  const insertGate = new Promise<void>((resolve) => {
    releaseInsert = resolve;
  });
  const begin = real.execute.bind(real);
  return {
    async execute(sql: string, params?: readonly SqlValue[]): Promise<void> {
      activeCalls += 1;
      maximumActiveCalls = Math.max(maximumActiveCalls, activeCalls);
      try {
        if (sql.startsWith('INSERT')) {
          signalInsertStart();
          if (options.holdInsert) await insertGate;
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (options.failInsert && sql.startsWith('INSERT')) throw new Error('injected statement failure');
        await begin(sql, params);
      } finally {
        activeCalls -= 1;
      }
    },
    query: real.query.bind(real),
    close: real.close.bind(real),
    maximumConcurrentCalls: () => maximumActiveCalls,
    waitForInsertStart: () => insertStarted,
    releaseInsert: () => releaseInsert(),
  };
}

function createFlakyCloseDriver(): SqlDriver & { closeCalls: () => number } {
  const real = createTestDriver();
  let calls = 0;
  return {
    execute: real.execute.bind(real),
    query: real.query.bind(real),
    async close(): Promise<void> {
      calls += 1;
      if (calls === 1) throw new Error('injected close failure');
      await real.close();
    },
    closeCalls: () => calls,
  };
}

function createFaultDriver(options: { failCommit?: boolean; failRollback?: boolean }): SqlDriver {
  const real = createTestDriver();
  let insideTransaction = false;
  const execute = real.execute.bind(real);
  return {
    async execute(sql: string, params?: readonly SqlValue[]): Promise<void> {
      const normalized = sql.trim().toUpperCase();
      if (normalized === 'BEGIN IMMEDIATE') insideTransaction = true;
      if (normalized === 'COMMIT' && options.failCommit) {
        throw new Error('commit failed');
      }
      if (normalized === 'ROLLBACK' && options.failRollback) {
        throw new Error('rollback failed');
      }
      await execute(sql, params);
      if (normalized === 'COMMIT' || normalized === 'ROLLBACK') insideTransaction = false;
      if (insideTransaction && options.failCommit && normalized === 'ROLLBACK') insideTransaction = false;
    },
    query(sql: string, params?: readonly SqlValue[]): Promise<readonly SqlRow[]> {
      return real.query(sql, params);
    },
    close(): Promise<void> {
      return real.close();
    },
  };
}
