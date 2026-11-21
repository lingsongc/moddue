import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/data/sqlite/database';
import { migrateDatabase, prototypeMigrations, type Migration } from '../../src/data/sqlite/migrations';
import { createTestDriver } from './sqliteTestDriver';

test('prototype migration creates the agreed tables and records schema version', async () => {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);

  const version = await db.query('PRAGMA user_version');
  const tables = await db.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  assert.deepEqual(version, [{ user_version: 1 }]);
  assert.deepEqual(tables, [
    { name: 'local_metadata' },
    { name: 'pending_operations' },
    { name: 'tasks' },
  ]);

  const taskColumns = await db.query('PRAGMA table_info(tasks)');
  assert.deepEqual(taskColumns.map((column) => column.name), ['id', 'title', 'created_at']);
  await db.close();
});

test('upgrade runs only migrations above the installed schema version', async () => {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const extensions: readonly Migration[] = [
    ...prototypeMigrations,
    { version: 2, statements: ['CREATE TABLE migration_two (id TEXT PRIMARY KEY)'] },
  ];

  await migrateDatabase(db, extensions);
  await migrateDatabase(db, extensions);

  assert.deepEqual(await db.query('PRAGMA user_version'), [{ user_version: 2 }]);
  assert.deepEqual(await db.query("SELECT name FROM sqlite_master WHERE name = 'migration_two'"), [{ name: 'migration_two' }]);
  await db.close();
});

test('concurrent startup migrations recheck schema version under the write lock', async () => {
  const db = createDatabase(createTestDriver());

  await Promise.all([migrateDatabase(db), migrateDatabase(db)]);

  assert.deepEqual(await db.query('PRAGMA user_version'), [{ user_version: 1 }]);
  assert.deepEqual(await db.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"), [
    { name: 'local_metadata' },
    { name: 'pending_operations' },
    { name: 'tasks' },
  ]);
  await db.close();
});

test('failing migration rolls back schema changes and user_version together', async () => {
  const db = createDatabase(createTestDriver());
  const broken: readonly Migration[] = [
    { version: 1, statements: ['CREATE TABLE partial_change (id TEXT PRIMARY KEY)', 'THIS IS NOT SQL'] },
  ];

  await assert.rejects(migrateDatabase(db, broken));
  assert.deepEqual(await db.query('PRAGMA user_version'), [{ user_version: 0 }]);
  assert.deepEqual(await db.query("SELECT name FROM sqlite_master WHERE name = 'partial_change'"), []);
  await db.close();
});

test('migration refuses a schema version newer than the supported migrations', async () => {
  const driver = createTestDriver();
  await driver.execute('PRAGMA user_version = 4');
  const db = createDatabase(driver);

  await assert.rejects(migrateDatabase(db), /newer|unsupported/i);
  await db.close();
});

test('migration list rejects gaps, duplicates, or invalid version ordering', async () => {
  const db = createDatabase(createTestDriver());

  await assert.rejects(
    migrateDatabase(db, [
      { version: 1, statements: ['CREATE TABLE first (id TEXT)'] },
      { version: 3, statements: ['CREATE TABLE third (id TEXT)'] },
    ]),
    /ordered|contiguous|version/i,
  );
  assert.deepEqual(await db.query('PRAGMA user_version'), [{ user_version: 0 }]);
  await db.close();
});
