// Full copies of notes' text: decides when waiting text is due to upload and saves it as a version, clears what Drive has
// stored, and merges versions received from other devices.
import type { Database, SqlExecutor, SqlRow } from '../../data/sqlite/sqlTypes';
import { decodeBytes, encodeBytes } from '../encoding';
import { readLocalScope, type RecordScope } from '../localRecords';
import { interimSnapshotLimits } from '../drive/snapshotLimits';
import { mergeText, sameText } from './noteText';
import { readSavedText } from './noteTextStore';
import type { NoteVersion, VersionReason } from './noteVersionFile';
import { isExpired, versionHistory, type HistoryEntry } from './versionHistory';

export interface NoteVersionStore {
  /** Saves the current text as a version, or returns the newest one if it already holds that text and stays listed for the
   *  same reason. Null without text. */
  capture(noteId: string, reason: VersionReason): Promise<string | null>;
  /** Captures the notes that are due and gives up to limit versions not yet in Drive, oldest first. Notes with text over
   *  maxBytes are left waiting and named in tooLarge. */
  takeDue(tx: SqlExecutor, options: { now: number; limit: number; maxBytes: number }): Promise<{ versionIds: string[]; tooLarge: string[] }>;
  /** Whether text is still due, or a version still waits, apart from the notes found too large. */
  hasDue(tx: SqlExecutor, options: { now: number; maxBytes: number; tooLarge: readonly string[] }): Promise<boolean>;
  read(tx: SqlExecutor, versionId: string): Promise<NoteVersion>;
  acknowledge(tx: SqlExecutor, versionId: string): Promise<void>;
  /** Merges a received version; true when the text or history changed. */
  receive(tx: SqlExecutor, version: NoteVersion, now: number): Promise<boolean>;
  /** Uploads every note's waiting text on the next run. */
  releaseAll(): Promise<void>;
  /** The versions to list for a note, newest first. */
  history(noteId: string): Promise<HistoryEntry[]>;
  /** One version with its text. */
  state(versionId: string): Promise<NoteVersion>;
  /** Saves waiting text as a version when it hasn't been able to upload for a while and no version is from the last hour. */
  captureHourly(noteId: string): Promise<boolean>;
  /** Removes versions no list shows, except any still waiting to upload to a connected account. */
  tidy(): Promise<void>;
}

/** Waiting text uploads once it is this long since the last edit, or since it began waiting. */
export const uploadIdleMs = 60_000;
export const uploadMaxWaitMs = 300_000;
const hourMs = 3_600_000;

const ofNote = 'app_data_id = ? AND generation = ? AND note_id = ?';

/** scope is read for every call, because connecting an account can change the dataset. */
export function createNoteVersionStore(database: Database, scope: (executor: SqlExecutor) => Promise<RecordScope> = readLocalScope,
  now: () => number = Date.now): NoteVersionStore {
  const partition = async (executor: SqlExecutor) => {
    const { appDataId, generation } = await scope(executor);
    return [appDataId, generation];
  };

  // Settles the wait up to the edits the version holds, so text typed later starts a wait of its own.
  async function captureIn(tx: SqlExecutor, noteId: string, reason: VersionReason, savedAt: number, maxBytes = Infinity): Promise<string | 'too-large' | null> {
    const key = [...await partition(tx), noteId];
    const { update, contentVersion } = await readSavedText(tx, await scope(tx), noteId);
    if (!update) return null;
    if (update.length > maxBytes) return 'too-large';
    // Text too large for Drive gets versions for this device only, and keeps waiting in case it is cut down.
    const staysHere = update.length > interimSnapshotLimits.nativeBytes;
    const edits = staysHere ? null : Number((await tx.query(`SELECT local_edits FROM note_bodies WHERE ${ofNote}`, key))[0].local_edits);
    const settled = `UPDATE note_bodies SET pending_since = NULL, upload_now = 0 WHERE ${ofNote}`;
    const [newest] = await tx.query(`SELECT id, state, uploaded, reason FROM note_versions WHERE ${ofNote} ORDER BY rowid DESC LIMIT 1`, key);
    // A version saved before a risky change must stay listed, which an ordinary one stops being once a later one follows it.
    if (newest && (reason === 'edit' || newest.reason !== 'edit') && sameText(decodeBytes(String(newest.state)), update)) {
      if (staysHere) return String(newest.id);
      if (newest.uploaded === 1) await tx.execute(`UPDATE note_bodies SET uploaded_edits = local_edits WHERE ${ofNote}`, key);
      else await tx.execute(`UPDATE note_versions SET edits = ? WHERE ${ofNote} AND id = ?`, [edits, ...key, String(newest.id)]);
      await tx.execute(settled, key);
      return String(newest.id);
    }
    const id = crypto.randomUUID();
    await insertVersion(tx, key, { versionId: id, noteId, savedAt: new Date(savedAt).toISOString(), reason, contentVersion, state: update }, edits);
    if (!staysHere) await tx.execute(settled, key);
    return id;
  }

  async function dueNotes(tx: SqlExecutor, now: number): Promise<string[]> {
    // A clock that was moved back must not hold text up, so the time since an edit counts in either direction.
    return (await tx.query(`SELECT note_id FROM note_bodies AS body WHERE app_data_id = ? AND generation = ?
      AND local_edits > max(uploaded_edits, coalesce((SELECT max(edits) FROM note_versions AS version WHERE version.app_data_id = body.app_data_id
        AND version.generation = body.generation AND version.note_id = body.note_id), 0))
      AND (upload_now = 1 OR abs(? - edited_at) >= ? OR abs(? - pending_since) >= ?) ORDER BY pending_since, note_id`,
    [...await partition(tx), now, uploadIdleMs, now, uploadMaxWaitMs])).map(row => String(row.note_id));
  }

  // Versions not yet in Drive, without reading their text; size is the length of its base64 form.
  async function unsentVersions(tx: SqlExecutor, maxBytes: number): Promise<{ id: string; noteId: string; fits: boolean }[]> {
    return (await tx.query(`SELECT id, note_id, length(state) AS size FROM note_versions
      WHERE app_data_id = ? AND generation = ? AND uploaded = 0 ORDER BY rowid`, await partition(tx)))
      .map(row => ({ id: String(row.id), noteId: String(row.note_id), fits: Number(row.size) <= Math.ceil(maxBytes / 3) * 4 }));
  }

  async function readVersion(executor: SqlExecutor, versionId: string): Promise<NoteVersion> {
    const [row] = await executor.query('SELECT * FROM note_versions WHERE app_data_id = ? AND generation = ? AND id = ?', [...await partition(executor), versionId]);
    if (!row) throw new Error('Note version is missing');
    return versionFrom(row);
  }

  async function entries(executor: SqlExecutor, where: string, params: (string | number)[]): Promise<(HistoryEntry & { noteId: string; uploaded: boolean })[]> {
    return (await executor.query(`SELECT id, note_id, saved_at, reason, content_version, uploaded FROM note_versions WHERE ${where}`, params))
      .map(row => ({ versionId: String(row.id), noteId: String(row.note_id), savedAt: Number(row.saved_at), reason: row.reason as VersionReason,
        contentVersion: Number(row.content_version), uploaded: row.uploaded === 1 }));
  }

  return {
    capture: (noteId, reason) => database.transaction(tx => captureIn(tx, noteId, reason, now())),

    async history(noteId) {
      return versionHistory(await entries(database, ofNote, [...await partition(database), noteId]), now())
        .map(({ versionId, savedAt, reason, contentVersion }) => ({ versionId, savedAt, reason, contentVersion }));
    },

    async state(versionId) {
      return readVersion(database, versionId);
    },

    captureHourly: noteId => database.transaction(async tx => {
      const key = [...await partition(tx), noteId], time = now();
      const [waiting] = await tx.query(`SELECT edited_at FROM note_bodies WHERE ${ofNote} AND abs(? - pending_since) >= ?
        AND NOT EXISTS (SELECT 1 FROM note_versions AS version WHERE version.app_data_id = note_bodies.app_data_id
          AND version.generation = note_bodies.generation AND version.note_id = note_bodies.note_id AND abs(? - version.saved_at) < ?)`,
      [...key, time, uploadMaxWaitMs, time, hourMs]);
      return waiting !== undefined && await captureIn(tx, noteId, 'edit', Number(waiting.edited_at)) !== null;
    }),

    tidy: () => database.transaction(async tx => {
      const key = await partition(tx), time = now();
      const connected = (await tx.query('SELECT 1 FROM connected_google_account')).length > 0;
      const byNote = new Map<string, (HistoryEntry & { uploaded: boolean })[]>();
      for (const entry of await entries(tx, 'app_data_id = ? AND generation = ?', key)) byNote.set(entry.noteId, [...byNote.get(entry.noteId) ?? [], entry]);
      for (const versions of byNote.values()) {
        const listed = new Set(versionHistory(versions, time).map(version => version.versionId));
        for (const { versionId, savedAt, uploaded } of versions) {
          if (listed.has(versionId) || (!uploaded && (connected || !isExpired(savedAt, time)))) continue;
          await tx.execute('DELETE FROM note_versions WHERE app_data_id = ? AND generation = ? AND id = ?', [...key, versionId]);
        }
      }
    }),

    async takeDue(tx, { now, limit, maxBytes }) {
      const tooLarge = new Set<string>();
      let captured = 0;
      for (const noteId of await dueNotes(tx, now)) {
        if (captured >= limit) break;
        if (await captureIn(tx, noteId, 'edit', now, maxBytes) === 'too-large') tooLarge.add(noteId);
        else captured++;
      }
      const unsent = await unsentVersions(tx, maxBytes);
      for (const { noteId, fits } of unsent) if (!fits) tooLarge.add(noteId);
      return { versionIds: unsent.filter(version => version.fits).slice(0, limit).map(version => version.id), tooLarge: [...tooLarge] };
    },

    async hasDue(tx, { now, maxBytes, tooLarge }) {
      return (await dueNotes(tx, now)).some(noteId => !tooLarge.includes(noteId))
        || (await unsentVersions(tx, maxBytes)).some(version => version.fits);
    },

    read: readVersion,

    async acknowledge(tx, versionId) {
      const key = [...await partition(tx), versionId];
      const [version] = await tx.query('SELECT note_id, edits FROM note_versions WHERE app_data_id = ? AND generation = ? AND id = ?', key);
      if (!version) return;
      await tx.execute('UPDATE note_versions SET uploaded = 1 WHERE app_data_id = ? AND generation = ? AND id = ?', key);
      await tx.execute(`UPDATE note_bodies SET uploaded_edits = max(uploaded_edits, ?) WHERE ${ofNote}`,
        [Number(version.edits ?? 0), key[0], key[1], String(version.note_id)]);
    },

    async receive(tx, version, now) {
      const key = [...await partition(tx), version.noteId];
      if ((await tx.query('SELECT 1 FROM note_versions WHERE app_data_id = ? AND generation = ? AND id = ?', [key[0], key[1], version.versionId])).length) return false;
      const saved = await readSavedText(tx, await scope(tx), version.noteId);
      const { text, changed } = mergeText(saved.update, version.state);
      if (changed) {
        // The merged text gets a new position, so an open note that has read everything before still finds it.
        await tx.execute('INSERT INTO note_updates (app_data_id, generation, note_id, body) VALUES (?, ?, ?, ?)', [...key, encodeBytes(text)]);
        await tx.execute(`DELETE FROM note_updates WHERE ${ofNote} AND seq <= ?`, [...key, saved.seq]);
      }
      await tx.execute(`INSERT INTO note_bodies (app_data_id, generation, note_id, content_version, edited_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (app_data_id, generation, note_id) DO UPDATE SET
        content_version = max(content_version, excluded.content_version), edited_at = max(edited_at, excluded.edited_at)`,
      [...key, version.contentVersion, Math.min(Date.parse(version.savedAt), now)]);
      await insertVersion(tx, key, version, null);
      return true;
    },

    async releaseAll() {
      await database.execute('UPDATE note_bodies SET upload_now = 1 WHERE app_data_id = ? AND generation = ? AND local_edits > uploaded_edits',
        await partition(database));
    },
  };
}

/** edits is what the version holds of this device's edits, or null for one that isn't uploaded: Drive already has it, or it is too large. */
async function insertVersion(tx: SqlExecutor, key: (string | number)[], version: NoteVersion, edits: number | null): Promise<void> {
  await tx.execute(`INSERT INTO note_versions (app_data_id, generation, note_id, id, saved_at, reason, content_version, state, edits, uploaded)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...key, version.versionId, Date.parse(version.savedAt), version.reason, version.contentVersion,
    encodeBytes(version.state), edits, edits === null ? 1 : 0]);
}

function versionFrom(row: SqlRow): NoteVersion {
  return { versionId: String(row.id), noteId: String(row.note_id), savedAt: new Date(Number(row.saved_at)).toISOString(),
    reason: row.reason as VersionReason, contentVersion: Number(row.content_version), state: decodeBytes(String(row.state)) };
}
