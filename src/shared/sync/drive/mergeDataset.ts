// Merge: copies this device's live records of every kind, and its notes' text, into the account's winning cloud dataset as new documents, keeps
// the Handbook this device had open, and binds the device to that dataset, in one transaction.
import type { Database } from '../../data/sqlite/sqlTypes';
import { createRecordDocumentStore } from '../recordDocumentStore';
import { readLiveRecords } from '../liveRecords';
import { readLocalScope } from '../localRecords';
import { mergeText } from '../notes/noteText';
import { appendTextIn, readSavedText } from '../notes/noteTextStore';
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
    for (const { type, record } of await readLiveRecords(tx, local)) {
      if (await store.createInTransaction(tx, type, { ...record, appDataId: target.appDataId })) count += 1;
      // Text with the same note ID began as the same document, so it merges even when the account already has the note.
      if (type !== 'note') continue;
      const { update, contentVersion } = await readSavedText(tx, local, record.id);
      if (update && mergeText((await readSavedText(tx, target, record.id)).update, update).changed) {
        const [body] = await tx.query('SELECT edited_at FROM note_bodies WHERE app_data_id = ? AND generation = ? AND note_id = ?', [local.appDataId, local.generation, record.id]);
        await appendTextIn(tx, target, record.id, update, contentVersion, { savedAt: Number(body.edited_at), uploadNow: true });
      }
    }
    await tx.execute(`INSERT INTO current_handbook SELECT ?, ?, handbook_id FROM current_handbook WHERE app_data_id = ? AND generation = ?
      ON CONFLICT(app_data_id, generation) DO NOTHING`, [target.appDataId, target.generation, local.appDataId, local.generation]);
    await tx.execute('UPDATE app_data SET id = ?, generation = ?', [target.appDataId, target.generation]);
    await bindDataset(tx, accountSub, winner);
    return count;
  });
  return { status: 'merged', scope: { accountSub, ...target }, copied };
}
