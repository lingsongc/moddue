import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHarnessReplica } from '../helpers/taskReplica';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { openTestDatabase } from '../helpers/sqliteDriver';

test('controlled replica uses the real repository and cannot retarget populated local data', async () => {
  const db = openTestDatabase(':memory:'); await migrateDatabase(db);
  const local = await createHarnessReplica('a', 'trusted-fixture', async () => db);
  try {
    const record = await local.repository.save({ id: 'offline', title: 'Offline capture', moduleId: null, category: 'assignment', status: 'pending', deadline: null });
    assert.equal(record.appDataId, 'trusted-fixture');
    assert.equal((await local.tasks.pending()).length, 1);
    await assert.rejects(createHarnessReplica('a', 'other-dataset', async () => db), /populated|retarget/i);
  } finally { await local.close(); }
});
