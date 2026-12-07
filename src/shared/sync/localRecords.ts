// The local dataset every record belongs to, and the count of records waiting to upload that sync status and disconnect use.
import type { SqlExecutor } from '../data/sqlite/sqlTypes';

export type RecordScope = { appDataId: string; generation: number };

export async function readLocalScope(executor: SqlExecutor): Promise<RecordScope> {
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id.trim()
    || !Number.isSafeInteger(rows[0].generation) || Number(rows[0].generation) < 1) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}

// Records of every kind with a local change not yet confirmed on Drive.
export async function countPendingUploads(executor: SqlExecutor): Promise<number> {
  const scope = await readLocalScope(executor);
  const rows = await executor.query('SELECT COUNT(*) AS count FROM sync_record_uploads WHERE app_data_id=? AND generation=?',
    [scope.appDataId, scope.generation]);
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('SQLite returned an invalid upload count');
  return count;
}
