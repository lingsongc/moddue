// Merge: copies this device's live records of every kind into the account's winning cloud dataset as new documents, keeps
// the Handbook this device had open, and binds the device to that dataset, in one transaction.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { createRecordDocumentStore } from '../recordDocumentStore';
import type { RecordType, SyncedRecords } from '../recordKinds';
import { readLocalScope } from '../localRecords';
import { bindDataset, linkedToOtherAccount } from './cloudDataset';
import type { DatasetClaimTransport, DriveScope } from './driveTransport';

export type MergeResult = { status: 'merged'; scope: DriveScope; copied: number } | { status: 'changed' };

export async function mergeIntoCloudDataset(database: Database, transport: DatasetClaimTransport, previewedClaimId: string): Promise<MergeResult> {
  const accountSub = transport.accountSub;
  // A failed listing throws, so an unreachable cloud never looks unchanged or empty.
  const [winner] = await transport.listClaims();
  if (!winner || winner.id !== previewedClaimId) return { status: 'changed' };
  const target = { appDataId: winner.appDataId, generation: winner.generation };
  const store = await createRecordDocumentStore(database, target);

  const copied = await database.transaction(async tx => {
    const local = await readLocalScope(tx);
    if (await linkedToOtherAccount(tx, local, accountSub)) throw new Error('This workspace is linked to a different Google account');
    let count = 0;
    for (const { type, record } of await liveRecords(tx, local.appDataId, local.generation, target.appDataId)) {
      if (await store.createInTransaction(tx, type, record)) count += 1;
    }
    await tx.execute(`INSERT INTO current_handbook SELECT ?, ?, handbook_id FROM current_handbook WHERE app_data_id = ? AND generation = ?
      ON CONFLICT(app_data_id, generation) DO NOTHING`, [target.appDataId, target.generation, local.appDataId, local.generation]);
    await tx.execute('UPDATE app_data SET id = ?, generation = ?', [target.appDataId, target.generation]);
    await bindDataset(tx, accountSub, winner);
    return count;
  });
  return { status: 'merged', scope: { accountSub, ...target }, copied };
}

// Current values of the live records in a local dataset, relabelled for the target dataset.
async function liveRecords(tx: SqlExecutor, appDataId: string, generation: number, targetAppDataId: string) {
  const rows = await tx.query(`SELECT entity_type, record_json FROM sync_record_views
    WHERE app_data_id = ? AND generation = ? AND deleted = 0 ORDER BY entity_type, entity_id`, [appDataId, generation]);
  return rows.map(row => ({
    type: String(row.entity_type) as RecordType,
    record: { ...JSON.parse(String(row.record_json)), appDataId: targetAppDataId } as SyncedRecords[RecordType],
  }));
}
