// The files placed in each note's text. A badge in the text is itself the link, so this is read from the text rather than
// stored, and edits, Undo, Restore and merges from other devices need no upkeep. A note is read again once its text changed.
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import type { RecordScope } from '../localRecords';
import { readUpdate } from './noteText';
import { readSavedText } from './noteTextStore';

type Read = { seq: number; fileIds: readonly string[] };
const reads = new WeakMap<SqlExecutor, Map<string, Read>>();

/** File IDs by note ID, for every note with files in its saved text, whatever state the note is in. */
export async function filesInNotes(executor: SqlExecutor, scope: RecordScope): Promise<Map<string, readonly string[]>> {
  const known = reads.get(executor) ?? new Map<string, Read>();
  reads.set(executor, known);
  const found = new Map<string, readonly string[]>();
  for (const row of await executor.query('SELECT note_id, MAX(seq) AS seq FROM note_updates WHERE app_data_id = ? AND generation = ? GROUP BY note_id',
    [scope.appDataId, scope.generation])) {
    const noteId = String(row.note_id);
    const key = JSON.stringify([scope.appDataId, scope.generation, noteId]);
    let read = known.get(key);
    if (read?.seq !== Number(row.seq)) {
      read = { seq: Number(row.seq), fileIds: await readFileIds(executor, scope, noteId) };
      known.set(key, read);
    }
    if (read.fileIds.length) found.set(noteId, read.fileIds);
  }
  return found;
}

// One damaged note must not stop files from being listed.
async function readFileIds(executor: SqlExecutor, scope: RecordScope, noteId: string): Promise<readonly string[]> {
  const { update } = await readSavedText(executor, scope, noteId);
  try {
    return readUpdate(update).fileIds;
  } catch {
    return [];
  }
}
