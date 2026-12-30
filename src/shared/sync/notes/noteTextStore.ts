// Saves each note's text as Yjs updates and counts the edits that still wait to upload. Text is kept under the note's ID,
// whether or not the note's record is on this device yet.
import type { Database, SqlExecutor } from '../../data/sqlite/sqlTypes';
import { decodeBytes, encodeBytes } from '../encoding';
import { readLocalScope, type RecordScope } from '../localRecords';
import { joinUpdates } from './noteText';

/** update is null when nothing was saved; seq is where the next read continues from. */
export type SavedText = { update: Uint8Array | null; seq: number; contentVersion: number };
export interface NoteTextStore {
  load(noteId: string): Promise<SavedText>;
  /** What was saved after seq, by this or another tab, or received; update is null when nothing was. */
  since(noteId: string, seq: number): Promise<SavedText>;
  append(noteId: string, update: Uint8Array, contentVersion: number): Promise<void>;
  /** Merges the note's saved edits into the newest one, so a tab that read before still finds what it lacks. */
  compact(noteId: string): Promise<void>;
  /** Uploads this note's waiting text on the next run, and tells subscribers when there is any. */
  release(noteId: string): Promise<void>;
  subscribeReleases(listener: () => void): () => void;
}
type NoteTextOptions = { now?: () => number; /** Read for every call, because connecting an account can change the dataset. */
  scope?: (executor: SqlExecutor) => Promise<RecordScope> };

const maxRows = 200;

export function createNoteTextStore(database: Database, { now = Date.now, scope = readLocalScope }: NoteTextOptions = {}): NoteTextStore {
  const releaseListeners = new Set<() => void>();
  const compact = (noteId: string) => database.transaction(async tx => {
    const key = [...partition(await scope(tx)), noteId];
    const rows = await textRows(tx, key, 0);
    const update = rows.length > 1 ? joinUpdates(rows.map(row => row.update)) : null;
    if (!update) return;
    const newest = rows.at(-1)!.seq;
    await tx.execute('UPDATE note_updates SET body = ? WHERE seq = ?', [encodeBytes(update), newest]);
    await tx.execute('DELETE FROM note_updates WHERE app_data_id = ? AND generation = ? AND note_id = ? AND seq < ?', [...key, newest]);
  });

  return {
    async load(noteId) {
      const { rows, ...saved } = await readSavedText(database, await scope(database), noteId, 0);
      if (rows > maxRows) await compact(noteId);
      return saved;
    },
    async since(noteId, seq) {
      const { rows: _, ...saved } = await readSavedText(database, await scope(database), noteId, seq);
      return saved;
    },

    append(noteId, update, contentVersion) {
      return database.transaction(async tx => appendTextIn(tx, await scope(tx), noteId, update, contentVersion, { savedAt: now() }));
    },

    compact,

    async release(noteId) {
      const waiting = await database.transaction(async tx => {
        const key = [...partition(await scope(tx)), noteId];
        const where = 'app_data_id = ? AND generation = ? AND note_id = ? AND local_edits > uploaded_edits';
        if ((await tx.query(`SELECT 1 FROM note_bodies WHERE ${where}`, key)).length === 0) return false;
        await tx.execute(`UPDATE note_bodies SET upload_now = 1 WHERE ${where}`, key);
        return true;
      });
      if (!waiting) return;
      for (const listener of releaseListeners) {
        try { listener(); } catch { /* A listener cannot undo the release. */ }
      }
    },

    subscribeReleases(listener) {
      releaseListeners.add(listener);
      return () => { releaseListeners.delete(listener); };
    },
  };
}

/** Saves an edit in the caller's transaction, to upload later, or on the next run when nobody is typing in the note. */
export async function appendTextIn(tx: SqlExecutor, scope: RecordScope, noteId: string, update: Uint8Array, contentVersion: number,
  { savedAt = Date.now(), uploadNow = false }: { savedAt?: number; uploadNow?: boolean } = {}): Promise<void> {
  const key = [...partition(scope), noteId];
  await tx.execute('INSERT INTO note_updates (app_data_id, generation, note_id, body) VALUES (?, ?, ?, ?)', [...key, encodeBytes(update)]);
  await tx.execute(`INSERT INTO note_bodies (app_data_id, generation, note_id, content_version, edited_at, local_edits, pending_since, upload_now)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (app_data_id, generation, note_id) DO UPDATE SET
    content_version = max(content_version, excluded.content_version), edited_at = excluded.edited_at,
    local_edits = local_edits + 1, pending_since = coalesce(pending_since, excluded.pending_since),
    upload_now = max(upload_now, excluded.upload_now)`, [...key, contentVersion, savedAt, savedAt, uploadNow ? 1 : 0]);
}

/** The note's text after seq and how many rows held it; usable inside a transaction. */
export async function readSavedText(executor: SqlExecutor, scope: RecordScope, noteId: string, seq = 0): Promise<SavedText & { rows: number }> {
  const key = [...partition(scope), noteId];
  const rows = await textRows(executor, key, seq);
  const [body] = await executor.query('SELECT content_version FROM note_bodies WHERE app_data_id = ? AND generation = ? AND note_id = ?', key);
  return { update: joinUpdates(rows.map(row => row.update)), seq: rows.at(-1)?.seq ?? seq, contentVersion: Number(body?.content_version ?? 0), rows: rows.length };
}

async function textRows(executor: SqlExecutor, key: (string | number)[], seq: number): Promise<{ seq: number; update: Uint8Array }[]> {
  return (await executor.query('SELECT seq, body FROM note_updates WHERE app_data_id = ? AND generation = ? AND note_id = ? AND seq > ? ORDER BY seq', [...key, seq]))
    .map(row => ({ seq: Number(row.seq), update: decodeBytes(String(row.body)) }));
}

function partition({ appDataId, generation }: RecordScope): (string | number)[] {
  return [appDataId, generation];
}
