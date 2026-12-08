// Decides which cloud dataset this device syncs with (claim an empty account, join one when this device is empty, or stop),
// and owns the account-binding helpers the merge reuses.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { readLocalScope, type RecordScope } from '../localRecords';
import { mayHaveCommitted, type ClaimFile, type DatasetClaimTransport, type DriveScope } from './driveTransport';

export type CloudDatasetResult =
  | { status: 'ready'; scope: DriveScope }
  | { status: 'blocked'; reason: 'local-data' | 'lost-race'; winner: ClaimFile }
  | { status: 'blocked'; reason: 'other-account' | 'cloud-missing' };

type Binding = { appDataId: string; generation: number; claimFileId: string; status: 'claiming' | 'bound' };

export async function resolveCloudDataset(database: Database, transport: DatasetClaimTransport): Promise<CloudDatasetResult> {
  const accountSub = transport.accountSub;
  const ready = (binding: { appDataId: string; generation: number }): CloudDatasetResult =>
    ({ status: 'ready', scope: { accountSub, appDataId: binding.appDataId, generation: binding.generation } });

  const local = await readLocalScope(database);
  if (await linkedToOtherAccount(database, local, accountSub)) return { status: 'blocked', reason: 'other-account' };

  let binding = await readBinding(database, accountSub);
  if (binding?.status === 'bound') {
    const [winner] = await transport.listClaims();
    if (!winner) return { status: 'blocked', reason: 'cloud-missing' };
    if (winner.id === binding.claimFileId) return ready(binding);
    const joined = await adopt(database, accountSub, winner);
    return joined.status === 'ready' ? joined : { status: 'blocked', reason: 'lost-race', winner };
  }
  if (!binding) {
    // A listing that fails throws here, so an unreachable cloud is never mistaken for an empty one.
    const [winner] = await transport.listClaims();
    if (winner) return adopt(database, accountSub, winner);
    // Another run may have started a claim meanwhile; its claim ID is reused.
    await database.execute('INSERT INTO cloud_datasets VALUES (?, ?, ?, ?, ?) ON CONFLICT(account_sub) DO NOTHING',
      [accountSub, local.appDataId, local.generation, await transport.generateId(), 'claiming']);
    binding = (await readBinding(database, accountSub))!;
  }

  try {
    await transport.createClaim(binding.claimFileId, { appDataId: binding.appDataId, generation: binding.generation });
  } catch (error) {
    // The claim may have been stored despite the error; the listing below decides.
    if (!mayHaveCommitted(error)) throw error;
  }
  const [winner] = await transport.listClaims();
  if (winner?.id === binding.claimFileId) {
    await database.execute("UPDATE cloud_datasets SET status = 'bound' WHERE account_sub = ?", [accountSub]);
    return ready(binding);
  }
  await database.execute("DELETE FROM cloud_datasets WHERE account_sub = ? AND status = 'claiming'", [accountSub]);
  if (!winner) throw new Error('Drive did not list the dataset claim');
  return adopt(database, accountSub, winner);
}

// Joins the winning dataset when it is this workspace, or when this device has no records to lose.
async function adopt(database: Database, accountSub: string, winner: ClaimFile): Promise<CloudDatasetResult> {
  return database.transaction(async tx => {
    const local = await readLocalScope(tx);
    if (local.appDataId !== winner.appDataId || local.generation !== winner.generation) {
      if (await countLiveLocalRecords(tx) !== 0) return { status: 'blocked', reason: 'local-data', winner } as const;
      await tx.execute('UPDATE app_data SET id = ?, generation = ?', [winner.appDataId, winner.generation]);
    }
    await bindDataset(tx, accountSub, winner);
    return { status: 'ready', scope: { accountSub, appDataId: winner.appDataId, generation: winner.generation } } as const;
  });
}

// Account A's workspace is never claimed in, or uploaded to, account B. A claim started in A counts even before its
// first sync binds it, because the claim file may already be in A's Drive.
export async function linkedToOtherAccount(executor: SqlExecutor, workspace: RecordScope, accountSub: string): Promise<boolean> {
  const scope = [workspace.appDataId, workspace.generation, accountSub];
  const rows = await executor.query(`SELECT account_sub FROM drive_bindings WHERE app_data_id = ? AND generation = ? AND account_sub <> ?
    UNION ALL SELECT account_sub FROM cloud_datasets WHERE app_data_id = ? AND generation = ? AND account_sub <> ?`, [...scope, ...scope]);
  return rows.length > 0;
}

export async function bindDataset(tx: SqlExecutor, accountSub: string, claim: ClaimFile): Promise<void> {
  await tx.execute(`INSERT INTO cloud_datasets VALUES (?, ?, ?, ?, 'bound')
    ON CONFLICT(account_sub) DO UPDATE SET app_data_id = excluded.app_data_id, generation = excluded.generation,
      claim_file_id = excluded.claim_file_id, status = 'bound'`,
  [accountSub, claim.appDataId, claim.generation, claim.id]);
}

// Live records of every kind in the current local dataset; rows left in an earlier dataset after a merge don't count.
async function countLiveLocalRecords(executor: SqlExecutor): Promise<number> {
  const local = await readLocalScope(executor);
  const [{ n }] = await executor.query('SELECT COUNT(*) AS n FROM sync_record_views WHERE app_data_id = ? AND generation = ? AND deleted = 0',
    [local.appDataId, local.generation]);
  return Number(n);
}

async function readBinding(executor: SqlExecutor, accountSub: string): Promise<Binding | null> {
  const [row] = await executor.query('SELECT app_data_id, generation, claim_file_id, status FROM cloud_datasets WHERE account_sub = ?', [accountSub]);
  if (!row) return null;
  return { appDataId: String(row.app_data_id), generation: Number(row.generation), claimFileId: String(row.claim_file_id), status: row.status === 'bound' ? 'bound' : 'claiming' };
}
