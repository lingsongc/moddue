// The note part of a Drive sync run: uploads the versions of text that is due and merges the versions other devices uploaded.
// The run supplies its session check, file IDs and verified upload, so notes and records share one Drive position and budget.
import type { SqlExecutor } from '../../data/sqlite/sqlTypes';
import type { DriveScope } from '../drive/driveTransport';
import type { SnapshotLimits } from '../drive/recordSnapshot';
import { decodeNoteVersion, encodeNoteVersion } from './noteVersionFile';
import type { NoteVersionStore } from './noteVersionStore';

export type NoteSyncRun = {
  /** Runs work in a transaction that first checks the run's session is still active. */
  run<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  generateIds(count: number): Promise<string[]>;
  upload(fileId: string, body: string, noteId: string): Promise<void>;
};
export interface NoteVersionSync {
  publish(run: NoteSyncRun, budget: number): Promise<{ published: number; tooLarge: string[] }>;
  hasMore(run: NoteSyncRun, tooLarge: readonly string[]): Promise<boolean>;
  /** Throws SnapshotError for a file that can't be trusted. */
  receive(run: NoteSyncRun, fileId: string, body: string): Promise<boolean>;
}
type NoteVersionSyncOptions = {
  store: NoteVersionStore; scope: DriveScope; limits: SnapshotLimits; now?: () => number;
  /** Called after received text is saved, and after waiting text is uploaded, so every tab's sync status follows. */
  onChange?: (noteId: string) => void;
};

export function createNoteVersionSync({ store, scope, limits, now = Date.now, onChange }: NoteVersionSyncOptions): NoteVersionSync {
  const maxBytes = limits.nativeBytes;
  const changed = (noteId: string) => {
    try { onChange?.(noteId); } catch { /* A listener cannot fail saved text. */ }
  };
  return {
    // Versions are read one at a time, because together they can be large. One whose upload fails or is unclear stays
    // waiting and goes again as another file, which other devices recognise by its version ID.
    async publish(run, budget) {
      const { versionIds, tooLarge } = await run.run(tx => store.takeDue(tx, { now: now(), limit: budget, maxBytes }));
      const fileIds = versionIds.length ? await run.generateIds(versionIds.length) : [];
      for (const [index, versionId] of versionIds.entries()) {
        const version = await run.run(tx => store.read(tx, versionId));
        await run.upload(fileIds[index], await encodeNoteVersion(fileIds[index], scope, version, limits), version.noteId);
        await run.run(tx => store.acknowledge(tx, versionId));
        changed(version.noteId);
      }
      return { published: versionIds.length, tooLarge };
    },

    hasMore: (run, tooLarge) => run.run(tx => store.hasDue(tx, { now: now(), maxBytes, tooLarge })),

    async receive(run, fileId, body) {
      const version = await decodeNoteVersion(body, fileId, scope, limits);
      if (!await run.run(tx => store.receive(tx, version, now()))) return false;
      changed(version.noteId);
      return true;
    },
  };
}
