import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabaseConnection, databaseThrough } from '../../src/shared/data/sqlite/databaseConnection';
import { createDatabase } from '../../src/shared/data/sqlite/sqlWrapper';
import { createTestDriver } from '../helpers/sqliteDriver';

test('a save can run between two steps of a long operation', async () => {
  const connection = createDatabaseConnection(async () => createDatabase(createTestDriver()));
  await connection.run(db => db.execute('CREATE TABLE notes (id TEXT)'));
  const database = databaseThrough(connection);
  const order: string[] = [];
  let resume!: () => void;
  const waiting = new Promise<void>(resolve => { resume = resolve; });
  const long = (async () => {
    await database.query('SELECT 1');
    order.push('first step');
    await waiting;
    await database.query('SELECT 1');
    order.push('second step');
  })();
  await new Promise(resolve => setTimeout(resolve, 0));
  await connection.run(db => db.execute("INSERT INTO notes VALUES ('saved')"));
  order.push('save');
  resume();
  await long;
  assert.deepEqual(order, ['first step', 'save', 'second step']);
  await database.close();
  assert.deepEqual(await connection.run(db => db.query('SELECT id FROM notes')), [{ id: 'saved' }]);
  await connection.close();
});
