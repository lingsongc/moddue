import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createTaskDocumentStore } from '../../src/shared/sync/taskDocumentStore';
import { task } from './taskDocumentFixtures';
import { openTestDatabase } from '../helpers/sqliteDriver';

const [file, mode, context] = process.argv.slice(2);
const db = openTestDatabase(file, sql => {
  if (mode === 'crash' && sql.startsWith('INSERT INTO sync_task_views')) process.exit(73);
  if (['title', 'status'].includes(mode) && sql.startsWith('INSERT INTO sync_task_documents')) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
});
await migrateDatabase(db);
const store = await createTaskDocumentStore(db, { appDataId: task.appDataId, generation: 1 });
if (mode === 'create') {
  await store.save({ requestId: 'create', taskId: task.id, command: { kind: 'create', record: task } });
} else {
  const bytes = context ? new Uint8Array(Buffer.from(context, 'base64')) : (await store.read(task.id))!.bytes;
  await store.save({ requestId: `child-${mode}`, taskId: task.id,
    command: { kind: 'change', context: bytes, edit: { kind: 'patch', fields: mode === 'status' ? { status: 'done' } : { title: 'Child title' } } } });
}
process.exit(0);
