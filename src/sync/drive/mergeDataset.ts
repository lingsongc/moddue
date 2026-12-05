// Merge: copies this device's live tasks into the account's winning cloud dataset as new documents and binds the device to it, in one transaction.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import type { TaskRecord } from '../../features/tasks/domain/task';
import { createTaskDocumentStore } from '../taskDocumentStore';
import type { DatasetClaimTransport, DriveScope } from './driveTransport';

export type MergeResult = { status: 'merged'; scope: DriveScope; copied: number } | { status: 'changed' };

export async function mergeIntoCloudDataset(database: Database, transport: DatasetClaimTransport, previewedClaimId: string): Promise<MergeResult> {
  const accountSub = transport.accountSub;
  // A failed listing throws, so an unreachable cloud never looks unchanged or empty.
  const [winner] = await transport.listClaims();
  if (!winner || winner.id !== previewedClaimId) return { status: 'changed' };
  const target = { appDataId: winner.appDataId, generation: winner.generation };
  const store = await createTaskDocumentStore(database, target);

  const copied = await database.transaction(async tx => {
    const [row] = await tx.query('SELECT id, generation FROM app_data');
    const local = { appDataId: String(row.id), generation: Number(row.generation) };
    const [owner] = await tx.query('SELECT account_sub FROM drive_task_bindings WHERE app_data_id = ? AND generation = ? AND account_sub <> ?',
      [local.appDataId, local.generation, accountSub]);
    if (owner) throw new Error('This workspace is linked to a different Google account');
    let count = 0;
    for (const record of await liveRecords(tx, local.appDataId, local.generation, target.appDataId)) {
      if (await store.createInTransaction(tx, record)) count += 1;
    }
    await tx.execute('UPDATE app_data SET id = ?, generation = ?', [target.appDataId, target.generation]);
    await tx.execute(`INSERT INTO cloud_datasets VALUES (?, ?, ?, ?, 'bound')
      ON CONFLICT(account_sub) DO UPDATE SET app_data_id = excluded.app_data_id, generation = excluded.generation,
        claim_file_id = excluded.claim_file_id, status = 'bound'`,
    [accountSub, target.appDataId, target.generation, winner.id]);
    return count;
  });
  return { status: 'merged', scope: { accountSub, ...target }, copied };
}

// Current values of the live tasks in a local dataset, relabelled for the target dataset.
async function liveRecords(tx: SqlExecutor, appDataId: string, generation: number, targetAppDataId: string): Promise<TaskRecord[]> {
  const rows = await tx.query(`SELECT task_id, title, module_id, category, status, deadline_json FROM sync_task_views
    WHERE app_data_id = ? AND generation = ? AND deleted = 0 ORDER BY task_id`, [appDataId, generation]);
  return rows.map(row => ({
    schemaVersion: 1, id: String(row.task_id), appDataId: targetAppDataId, title: String(row.title),
    moduleId: row.module_id === null ? null : String(row.module_id), category: String(row.category),
    status: row.status as TaskRecord['status'],
    deadline: row.deadline_json === null ? null : JSON.parse(String(row.deadline_json)) as TaskRecord['deadline'],
  }));
}
