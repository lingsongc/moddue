// The files placed in each note's text. A badge in the text is itself the link, so this is read from the text rather than
// stored, and edits, Undo, Restore and merges from other devices need no upkeep.
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import type { RecordScope } from '../localRecords';
import { savedContents } from './savedContents';

/** File IDs by note ID, for every note with files in its saved text, whatever state the note is in. */
export async function filesInNotes(executor: SqlExecutor, scope: RecordScope): Promise<Map<string, readonly string[]>> {
  return new Map([...await savedContents(executor, scope)].filter(([, { fileIds }]) => fileIds.length > 0).map(([noteId, { fileIds }]) => [noteId, fileIds]));
}
