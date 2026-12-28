// What every note on this device holds, for search and for the files placed in notes. Kept in memory and read again only for
// notes whose saved text changed, so saving and receiving text cost nothing extra.
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import { decodeBytes } from '../encoding';
import type { RecordScope } from '../localRecords';
import { joinUpdates, readUpdate, type NoteContents } from './noteText';

type Read = { seq: number; contents: NoteContents };
const reads = new WeakMap<SqlExecutor, Map<string, Read>>();
// Notes read in one query. A query for each note would take seconds in a large collection.
const batchSize = 100;

/** Contents by note ID, for every note with saved text, whatever state the note is in. */
export async function savedContents(executor: SqlExecutor, scope: RecordScope): Promise<Map<string, NoteContents>> {
  const known = reads.get(executor) ?? new Map<string, Read>();
  reads.set(executor, known);
  const partition = [scope.appDataId, scope.generation];
  const keyOf = (noteId: string) => JSON.stringify([...partition, noteId]);
  const newest = (await executor.query('SELECT note_id, MAX(seq) AS seq FROM note_updates WHERE app_data_id = ? AND generation = ? GROUP BY note_id', partition))
    .map(row => ({ noteId: String(row.note_id), seq: Number(row.seq) }));

  const changed = newest.filter(({ noteId, seq }) => known.get(keyOf(noteId))?.seq !== seq);
  for (let from = 0; from < changed.length; from += batchSize) {
    const batch = changed.slice(from, from + batchSize);
    const saved = new Map<string, { seq: number; bodies: string[] }>();
    for (const row of await executor.query(`SELECT note_id, seq, body FROM note_updates WHERE app_data_id = ? AND generation = ?
      AND note_id IN (${batch.map(() => '?').join()}) ORDER BY seq`, [...partition, ...batch.map(item => item.noteId)])) {
      const bodies = saved.get(String(row.note_id))?.bodies ?? [];
      saved.set(String(row.note_id), { seq: Number(row.seq), bodies: [...bodies, String(row.body)] });
    }
    for (const [noteId, { seq, bodies }] of saved) known.set(keyOf(noteId), { seq, contents: readContents(bodies) });
  }
  return new Map(newest.flatMap(({ noteId }) => {
    const read = known.get(keyOf(noteId));
    return read ? [[noteId, read.contents] as const] : [];
  }));
}

// One damaged note must not stop the others from being read.
function readContents(bodies: readonly string[]): NoteContents {
  try {
    return readUpdate(joinUpdates(bodies.map(decodeBytes)));
  } catch {
    return { text: '', imageIds: [], fileIds: [] };
  }
}
