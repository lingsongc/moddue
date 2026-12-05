// Decides which cloud dataset this device syncs with: claim an empty account, join one when this device is empty, or stop.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { DriveTransportError, type ClaimFile, type DatasetClaimTransport, type DriveScope } from './driveTransport';

export type CloudDatasetResult =
  | { status: 'ready'; scope: DriveScope }
  | { status: 'blocked'; reason: 'local-data' | 'lost-race'; winner: ClaimFile }
  | { status: 'blocked'; reason: 'other-account' | 'cloud-missing' };

type Binding = { appDataId: string; generation: number; claimFileId: string; status: 'claiming' | 'bound' };

export async function resolveCloudDataset(database: Database, transport: DatasetClaimTransport): Promise<CloudDatasetResult> {
  const accountSub = transport.accountSub;
  const ready = (binding: { appDataId: string; generation: number }): CloudDatasetResult =>
    ({ status: 'ready', scope: { accountSub, appDataId: binding.appDataId, generation: binding.generation } });

  // Account A's workspace is never claimed in, or uploaded to, account B.
  const local = await readWorkspace(database);
  const [owner] = await database.query('SELECT account_sub FROM drive_task_bindings WHERE app_data_id = ? AND generation = ? AND account_sub <> ?',
    [local.appDataId, local.generation, accountSub]);
  if (owner) return { status: 'blocked', reason: 'other-account' };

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
    binding = { ...local, claimFileId: await transport.generateId(), status: 'claiming' };
    await database.execute('INSERT INTO cloud_datasets VALUES (?, ?, ?, ?, ?)',
      [accountSub, binding.appDataId, binding.generation, binding.claimFileId, 'claiming']);
  }

  try {
    await transport.createClaim(binding.claimFileId, { appDataId: binding.appDataId, generation: binding.generation });
  } catch (error) {
    // The claim may have been stored despite the error; the listing below decides.
    const ambiguous = error instanceof DriveTransportError && (error.status === 0 || error.status === 409 || error.status >= 500);
    if (!ambiguous) throw error;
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

// Joins the winning dataset when it is this workspace, or when this device has no tasks to lose.
async function adopt(database: Database, accountSub: string, winner: ClaimFile): Promise<CloudDatasetResult> {
  return database.transaction(async tx => {
    const local = await readWorkspace(tx);
    if (local.appDataId !== winner.appDataId || local.generation !== winner.generation) {
      if (await countLiveLocalTasks(tx) !== 0) return { status: 'blocked', reason: 'local-data', winner } as const;
      await tx.execute('UPDATE app_data SET id = ?, generation = ?', [winner.appDataId, winner.generation]);
    }
    await tx.execute(`INSERT INTO cloud_datasets VALUES (?, ?, ?, ?, 'bound')
      ON CONFLICT(account_sub) DO UPDATE SET app_data_id = excluded.app_data_id, generation = excluded.generation,
        claim_file_id = excluded.claim_file_id, status = 'bound'`,
    [accountSub, winner.appDataId, winner.generation, winner.id]);
    return { status: 'ready', scope: { accountSub, appDataId: winner.appDataId, generation: winner.generation } } as const;
  });
}

// Live tasks in the current local dataset; rows left in an earlier dataset after a merge don't count.
export async function countLiveLocalTasks(executor: SqlExecutor): Promise<number> {
  const local = await readWorkspace(executor);
  const [{ n }] = await executor.query('SELECT COUNT(*) AS n FROM sync_task_views WHERE app_data_id = ? AND generation = ? AND deleted = 0',
    [local.appDataId, local.generation]);
  return Number(n);
}

async function readWorkspace(executor: SqlExecutor): Promise<{ appDataId: string; generation: number }> {
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !Number.isSafeInteger(rows[0].generation)) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}

async function readBinding(executor: SqlExecutor, accountSub: string): Promise<Binding | null> {
  const [row] = await executor.query('SELECT app_data_id, generation, claim_file_id, status FROM cloud_datasets WHERE account_sub = ?', [accountSub]);
  if (!row) return null;
  return { appDataId: String(row.app_data_id), generation: Number(row.generation), claimFileId: String(row.claim_file_id), status: row.status === 'bound' ? 'bound' : 'claiming' };
}
