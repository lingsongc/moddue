import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SQLiteConnection } from '@capacitor-community/sqlite';
import { openNativeDriver } from '../../src/data/sqlite/adapters/native';

test('native close can be retried after plugin close failure while SQL stays blocked', async (context) => {
  let closeCalls = 0;
  const connection = {
    async isDBOpen() {
      return { result: false };
    },
    async open() {},
    async rollbackTransaction() {
      return {};
    },
    async query() {
      return { values: [] };
    },
    async close() {},
  };
  // Mock every plugin call the driver makes on open so the test never reaches the real plugin.
  context.mock.method(SQLiteConnection.prototype, 'checkConnectionsConsistency', async () => ({ result: true }));
  context.mock.method(SQLiteConnection.prototype, 'isConnection', async () => ({ result: false }));
  context.mock.method(SQLiteConnection.prototype, 'createConnection', async () => connection as never);
  context.mock.method(SQLiteConnection.prototype, 'closeConnection', async () => {
    closeCalls += 1;
    if (closeCalls === 1) throw new Error('injected close failure');
  });

  const driver = await openNativeDriver('retry-close-test');
  await assert.rejects(driver.close(), /injected close failure/);
  await assert.rejects(driver.query('SELECT 1'), /closed|closing/i);

  await driver.close();
  assert.equal(closeCalls, 2);
  await assert.rejects(driver.execute('SELECT 1'), /closed/i);
});

// A mock native connection that records every call in order.
function createRecordingConnection(log: string[], options: { isOpen: boolean; openError?: Error }) {
  return {
    async isDBOpen() { log.push('isDBOpen'); return { result: options.isOpen }; },
    async open() { log.push('open'); if (options.openError) throw options.openError; },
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
