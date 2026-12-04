import type { Database } from '../../src/data/sqlite/sqlTypes';
import { createTaskRepository } from '../../src/features/tasks/data-access/taskRepository';
import { createTaskDocumentStore } from '../../src/sync/taskDocumentStore';

/** Explicit fixture setup, never a production workspace selection or replacement operation. */
export async function createHarnessReplica(replica: string, datasetId: string, open?: (name: string) => Promise<Database>) {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(replica) || !/^[A-Za-z0-9_-]{1,80}$/.test(datasetId)) throw new Error('Use letters, digits, underscores or hyphens for fixture identifiers');
  const name = `drive-manual-${replica}`;
  const database = await (open ?? (async databaseName => (await import('../../src/data/sqlite/openDatabase')).openDatabase(databaseName)))(name);
  // The injected test opener may share its handle with the caller, so do not close it on setup rejection.
  try {
    await database.transaction(async tx => {
      const [current] = await tx.query('SELECT id,generation FROM app_data');
      if (current?.id === datasetId && current.generation === 1) return;
      const [{ n: records }] = await tx.query(`SELECT
        (SELECT COUNT(*) FROM sync_task_documents)+(SELECT COUNT(*) FROM sync_task_views)+
        (SELECT COUNT(*) FROM sync_task_uploads)+(SELECT COUNT(*) FROM sync_task_receipts)+
        (SELECT COUNT(*) FROM task_save_confirmations) AS n`);
      const bindingTable = await tx.query("SELECT name FROM sqlite_master WHERE type='table' AND name='drive_task_bindings'");
      const bindings = bindingTable.length ? await tx.query('SELECT account_sub FROM drive_task_bindings') : [];
      if (records !== 0 || bindings.length) throw new Error('Cannot retarget a populated or account-bound fixture. Choose another replica label.');
      await tx.execute('UPDATE app_data SET id=?,generation=1', [datasetId]);
    });
    const scope = { appDataId: datasetId, generation: 1 };
    const tasks = await createTaskDocumentStore(database, scope);
    const repository = createTaskRepository(name, { openDatabase: async () => database });
    return { name, database, scope, tasks, repository, async close() { await repository.close(); await database.close(); } };
  } catch (error) {
    if (!open) await database.close();
    throw error;
  }
}
