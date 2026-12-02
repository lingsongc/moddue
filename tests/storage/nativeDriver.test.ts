import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SQLiteConnection } from '@capacitor-community/sqlite';
import { openNativeDriver } from '../../src/data/sqlite/drivers/nativeDriver';
import { createDatabase } from '../../src/data/sqlite/sqlWrapper';

// A mock native connection that records every call in order.
function createRecordingConnection(log: string[], options: { isOpen: boolean; openError?: Error }) {
  return {
    async isDBOpen() { log.push('isDBOpen'); return { result: options.isOpen }; },
    async open() { log.push('open'); if (options.openError) throw options.openError; },
    async beginTransaction() { log.push('beginTransaction'); return {}; },
    async commitTransaction() { log.push('commitTransaction'); return {}; },
    async rollbackTransaction() { log.push('rollbackTransaction'); return {}; },
    async execute() { log.push('execute'); return {}; },
    async run() { log.push('run'); return {}; },
    async query() { log.push('query'); return { values: [] }; },
    async close() {},
  };
}

test('native open reuses a connection the plugin already holds and rolls back a leftover transaction', async (context) => {
  const log: string[] = [];
  const connection = createRecordingConnection(log, { isOpen: true });
  context.mock.method(SQLiteConnection.prototype, 'checkConnectionsConsistency', async () => { log.push('checkConnectionsConsistency'); return { result: false }; });
  context.mock.method(SQLiteConnection.prototype, 'isConnection', async () => { log.push('isConnection'); return { result: true }; });
  context.mock.method(SQLiteConnection.prototype, 'retrieveConnection', async (name: string, readonly: boolean) => {
    log.push(`retrieveConnection:${name}:${readonly}`);
    return connection as never;
  });
  context.mock.method(SQLiteConnection.prototype, 'createConnection', async (name: string) => {
    log.push('createConnection');
    throw new Error(`Connection ${name} already exists`);
  });

  const driver = await openNativeDriver('reuse-test');
  await driver.query('SELECT 1');
  // The database is already open, so open() is skipped.
  assert.deepEqual(log, [
    'checkConnectionsConsistency',
    'isConnection',
    'retrieveConnection:reuse-test:false',
    'isDBOpen',
    'rollbackTransaction',
    'query',
  ]);
});

test('native open creates, opens and rolls back a connection the plugin does not hold', async (context) => {
  const log: string[] = [];
  const createArgs: unknown[][] = [];
  const connection = createRecordingConnection(log, { isOpen: false });
  context.mock.method(SQLiteConnection.prototype, 'checkConnectionsConsistency', async () => { log.push('checkConnectionsConsistency'); return { result: true }; });
  context.mock.method(SQLiteConnection.prototype, 'isConnection', async () => { log.push('isConnection'); return { result: false }; });
  context.mock.method(SQLiteConnection.prototype, 'createConnection', async (...args: unknown[]) => {
    log.push('createConnection');
    createArgs.push(args);
    return connection as never;
  });

  const driver = await openNativeDriver('create-test');
  await driver.execute('INSERT INTO tasks (id) VALUES (?)', ['x']);
  assert.deepEqual(createArgs, [['create-test', false, 'no-encryption', 1, false]]);
  assert.deepEqual(log.slice(0, 6), ['checkConnectionsConsistency', 'isConnection', 'createConnection', 'isDBOpen', 'open', 'rollbackTransaction']);
  assert.ok(log.length > 6, 'the first statement runs after the rollback');
});

test('native open failure closes the new connection and reports both errors when that close fails', async (context) => {
  const openError = new Error('injected open failure');
  const closeError = new Error('injected close failure');
  let closeFails = false;
  const closeArgs: unknown[][] = [];
  const connection = createRecordingConnection([], { isOpen: false, openError });
  context.mock.method(SQLiteConnection.prototype, 'checkConnectionsConsistency', async () => ({ result: true }));
  context.mock.method(SQLiteConnection.prototype, 'isConnection', async () => ({ result: false }));
  context.mock.method(SQLiteConnection.prototype, 'createConnection', async () => connection as never);
  context.mock.method(SQLiteConnection.prototype, 'closeConnection', async (...args: unknown[]) => {
    closeArgs.push(args);
    if (closeFails) throw closeError;
  });

  await assert.rejects(openNativeDriver('open-fail'), error => error === openError);
  assert.deepEqual(closeArgs, [['open-fail', false]]);

  closeFails = true;
  await assert.rejects(openNativeDriver('open-fail'), (error: unknown) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [openError, closeError]);
    return true;
  });
});

test('a database transaction reaches the plugin as begin, run and commit calls', async (context) => {
  const log: string[] = [];
  const connection = createRecordingConnection(log, { isOpen: true });
  context.mock.method(SQLiteConnection.prototype, 'checkConnectionsConsistency', async () => ({ result: true }));
  context.mock.method(SQLiteConnection.prototype, 'isConnection', async () => ({ result: false }));
  context.mock.method(SQLiteConnection.prototype, 'createConnection', async () => connection as never);
  context.mock.method(SQLiteConnection.prototype, 'closeConnection', async () => {});

  const database = createDatabase(await openNativeDriver('transaction-test'));
  log.length = 0;
  await database.transaction(tx => tx.execute('INSERT INTO tasks (id) VALUES (?)', ['x']));
  await assert.rejects(database.transaction(async () => { throw new Error('abort'); }), /abort/);
  await database.close();

  assert.deepEqual(log, ['beginTransaction', 'run', 'commitTransaction', 'beginTransaction', 'rollbackTransaction']);
});
