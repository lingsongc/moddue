// Durable Drive transport state for one account binding: session fencing, discovery progress, acknowledging uploaded
// record versions, merging received ones and the files set aside for review.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { canonicalJson } from '../encoding';
import { IncompatibleRecordRootsError, InvalidMergedRecordError } from '../recordDocument';
import type { RecordDocumentStore } from '../recordDocumentStore';
import type { RecordType } from '../recordKinds';
import type { DriveScope } from './driveTransport';
import type { ValidatedRecordSnapshot } from './recordSnapshot';

export type Progress = { phase: 'listing' | 'changes'; baseline: string; token: string | null };
export type SkipReason = 'invalid' | 'unsupported' | 'oversize' | 'unavailable' | 'incompatible';

// This run's session was ended by a disconnect, a newer run or a workspace change; the run stops without writing.
export class TransportSessionEndedError extends Error {
  constructor() { super('Transport session is no longer active'); }
}

export async function createRecordTransportStore(database: Database, records: RecordDocumentStore, input: DriveScope) {
  const scope = { ...input }, partition = [scope.accountSub, scope.appDataId, scope.generation];
  const session = crypto.randomUUID();
  if (!scope.accountSub?.trim() || !scope.appDataId?.trim() || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid transport binding');
  await database.transaction(async tx => {
    const rows = await tx.query('SELECT id,generation FROM app_data');
    if (rows.length !== 1 || rows[0].id !== scope.appDataId || rows[0].generation !== scope.generation) throw new Error('Transport dataset does not match the local workspace');
    const [binding] = await tx.query('SELECT account_sub FROM drive_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    if (binding && binding.account_sub !== scope.accountSub) throw new Error('This local workspace is already bound to another account');
    await tx.execute(`INSERT INTO drive_bindings VALUES (?,?,?,?,NULL)
      ON CONFLICT(app_data_id,generation) DO UPDATE SET session_id=excluded.session_id`,
    [scope.appDataId, scope.generation, scope.accountSub, session]);
  });

  async function guard(tx: SqlExecutor): Promise<void> {
    const [row] = await tx.query('SELECT account_sub,session_id FROM drive_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    const [active] = await tx.query('SELECT id,generation FROM app_data');
    if (row?.account_sub !== scope.accountSub || row.session_id !== session
      || active?.id !== scope.appDataId || active.generation !== scope.generation) throw new TransportSessionEndedError();
  }
  async function state(tx: SqlExecutor): Promise<Progress | null> {
    const [row] = await tx.query('SELECT progress_json FROM drive_bindings WHERE app_data_id=? AND generation=?', [scope.appDataId, scope.generation]);
    return row?.progress_json ? JSON.parse(String(row.progress_json)) as Progress : null;
  }
  async function skip(tx: SqlExecutor, fileId: string, reason: SkipReason): Promise<void> {
    await tx.execute('INSERT OR IGNORE INTO drive_skipped VALUES (?,?,?,?,?)', [...partition, fileId, reason]);
  }
  async function replace(tx: SqlExecutor, expected: Progress | null, next: Progress): Promise<void> {
    if (canonicalJson(await state(tx)) !== canonicalJson(expected)) throw new Error('Transport discovery progress changed');
    await tx.execute('UPDATE drive_bindings SET progress_json=? WHERE app_data_id=? AND generation=?', [JSON.stringify(next), scope.appDataId, scope.generation]);
  }

  return {
    async guard() { await database.transaction(guard); },
    /** Runs other sync work in a transaction that writes nothing once this session has ended. */
    run<T>(work: (tx: SqlExecutor) => Promise<T>) { return database.transaction(async tx => { await guard(tx); return work(tx); }); },
    async disconnect() {
      await database.execute('UPDATE drive_bindings SET session_id=NULL WHERE app_data_id=? AND generation=? AND session_id=?', [scope.appDataId, scope.generation, session]);
    },
    progress() { return database.transaction(async tx => { await guard(tx); return state(tx); }); },
    setProgress(expected: Progress | null, next: Progress) {
      return database.transaction(async tx => { await guard(tx); await replace(tx, expected, next); });
    },
    // Clears the pending upload of a record version Drive has stored, unless a newer version replaced it meanwhile.
    acknowledge(key: { type: RecordType; id: string }, token: string) {
      return database.transaction(async tx => { await guard(tx); await records.acknowledgeInTransaction(tx, key.type, key.id, token); });
    },
    // Merges one downloaded record in a transaction and returns whether local data changed. A document that can't be
    // combined with the local one, or whose combination breaks a record rule, is set aside instead.
    receive(fileId: string, snapshot: ValidatedRecordSnapshot) {
      return database.transaction(async tx => {
        await guard(tx);
        const [before] = await tx.query('SELECT heads_json FROM sync_record_views WHERE app_data_id=? AND generation=? AND entity_type=? AND entity_id=?',
          [scope.appDataId, scope.generation, snapshot.type, snapshot.id]);
        try {
          const view = await records.receive(tx, snapshot.type, snapshot.id, snapshot.bytes, scope);
          return before?.heads_json !== JSON.stringify(view.heads);
        } catch (error) {
          if (!(error instanceof IncompatibleRecordRootsError || error instanceof InvalidMergedRecordError)) throw error;
          await skip(tx, fileId, 'incompatible');
          return false;
        }
      });
    },
    skip(fileId: string, reason: SkipReason) {
      return database.transaction(async tx => { await guard(tx); await skip(tx, fileId, reason); });
    },
    async attention() {
      return database.transaction(async tx => {
        await guard(tx);
        const [row] = await tx.query('SELECT COUNT(*) AS n FROM drive_skipped WHERE account_sub=? AND app_data_id=? AND generation=?', partition);
        return Number(row.n);
      });
    },
  };
}
