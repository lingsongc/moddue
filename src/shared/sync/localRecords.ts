// The local dataset every record belongs to, and the count of records and notes' text waiting to upload that sync status and disconnect use.
import type { SqlExecutor, SqlRow } from '../data/sqlite/sqlTypes';

export type RecordScope = { appDataId: string; generation: number };

export async function readLocalScope(executor: SqlExecutor): Promise<RecordScope> {
  const rows = await executor.query('SELECT id, generation FROM app_data');
  if (rows.length !== 1 || typeof rows[0].id !== 'string' || !rows[0].id.trim()
    || !Number.isSafeInteger(rows[0].generation) || Number(rows[0].generation) < 1) throw new Error('Local dataset scope is missing or invalid');
  return { appDataId: rows[0].id, generation: Number(rows[0].generation) };
}

// Records of every kind, and notes' text, with a local change not yet confirmed on Drive.
export async function countPendingUploads(executor: SqlExecutor): Promise<number> {
  const scope = await readLocalScope(executor);
  const records = readCount(await executor.query('SELECT COUNT(*) AS count FROM sync_record_uploads WHERE app_data_id=? AND generation=?',
    [scope.appDataId, scope.generation]));
  return records + await countWaitingNotes(executor);
}

/** Notes with text, or a saved version of it, that Drive doesn't have yet. */
export async function countWaitingNotes(executor: SqlExecutor): Promise<number> {
  const { appDataId, generation } = await readLocalScope(executor);
  return readCount(await executor.query(`SELECT COUNT(*) AS count FROM (
    SELECT note_id FROM note_bodies WHERE app_data_id = ? AND generation = ? AND local_edits > uploaded_edits
    UNION SELECT note_id FROM note_versions WHERE app_data_id = ? AND generation = ? AND uploaded = 0)`, [appDataId, generation, appDataId, generation]));
}

function readCount(rows: readonly SqlRow[]): number {
  const count = rows[0]?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('SQLite returned an invalid upload count');
  return count;
}
