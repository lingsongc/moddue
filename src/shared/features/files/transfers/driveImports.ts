// Add from Google Drive: checks the files the user picked, then downloads each and adds it to a folder as an ordinary new
// file. A file is held in memory until its size and checksum match, so nothing partial is ever added.
import type { DriveContentTransport, MyDriveTransport, PickedFile } from '../../../sync/drive/driveTransport';
import { ModuleDeletedError } from '../../../sync/liveRecords';
import { FolderDeletedError } from '../../../sync/placement';
import { sha256Hex, StorageFullError } from '../data-access/attachmentContentStore';
import { newFileError } from '../domain/attachment';
import { createCopyGuard, type CopyGuardOptions } from './copyGuard';
import type { DriveJobRun } from './driveJob';
import { StoppedError, stopReason, type ImportResult, type RefusedFile, type Stopped } from './driveMessages';

type PickTransport = MyDriveTransport & Pick<DriveContentTransport, 'downloadRange'>;
type DriveImportsOptions = CopyGuardOptions & {
  /** Null without usable Google access. */
  connect(signal: AbortSignal): Promise<PickTransport | null>;
  add(file: NewPlace & { filename: string; contents: Blob }): Promise<unknown>;
};
type NewPlace = { moduleId: string | null; folderId: string | null };
export type CheckedFiles = { files: PickedFile[]; refused: RefusedFile[]; stopped: Stopped };

const rangeBytes = 8 * 1024 * 1024;

export function createDriveImports({ connect, add, ...allowed }: DriveImportsOptions) {
  return {
    /** Reads what was picked, leaving out what Moddue can't add, before anything is downloaded. */
    async check(run: DriveJobRun, ids: readonly string[]): Promise<CheckedFiles> {
      const files: PickedFile[] = [];
      const refused: RefusedFile[] = [];
      try {
        const drive = await connect(run.signal);
        if (!drive) return { files, refused, stopped: 'reconnect' };
        for (const id of ids) {
          try {
            const file = await drive.pickedFile(id);
            const problem = newFileError({ type: file.mimeType, size: file.size });
            if (problem) refused.push({ name: file.name, reason: problem });
            else files.push(file);
          } catch (error) {
            if (run.cancelled() || stopReason(error)) throw error;
            refused.push({ name: null, reason: '' });
          }
        }
        return { files, refused, stopped: null };
      } catch (error) {
        return { files: [], refused, stopped: run.cancelled() ? 'cancelled' : stopReason(error) ?? 'failed' };
      }
    },

    /** confirmed: the user agreed to mobile data for all of these files. */
    async run(run: DriveJobRun, files: readonly PickedFile[], place: NewPlace, confirmed: boolean): Promise<ImportResult> {
      const result: ImportResult = { added: 0, refused: [], stopped: null };
      const guard = createCopyGuard(allowed, run, confirmed);
      for (const [index, file] of files.entries()) {
        run.step('add', index + 1, files.length);
        try {
          guard.stillAllowed();
          const drive = await connect(run.signal);
          if (!drive || drive.accountSub !== guard.account) throw new StoppedError('reconnect');
          const pieces: Uint8Array<ArrayBuffer>[] = [];
          for (let start = 0; start < file.size; start += rangeBytes) {
            await guard.beforeTransfer();
            pieces.push(await drive.downloadRange(file.id, start, Math.min(start + rangeBytes, file.size)));
          }
          const contents = new Blob(pieces, { type: file.mimeType });
          const intact = file.sha256 === null || await sha256Hex(contents) === file.sha256;
          guard.stillAllowed();
          if (!intact) result.refused.push({ name: file.name, reason: 'Try again.' });
          else {
            await add({ ...place, filename: file.name, contents });
            result.added++;
          }
        } catch (error) {
          const stopped = run.cancelled() ? 'cancelled' : stopReason(error);
          const placeDeleted = error instanceof ModuleDeletedError || error instanceof FolderDeletedError;
          if (stopped || placeDeleted || error instanceof StorageFullError) {
            result.stopped = stopped ?? 'failed';
            const reason = error instanceof StorageFullError ? error.message : placeDeleted ? 'The folder was deleted.' : '';
            for (const left of files.slice(index)) result.refused.push({ name: left.name, reason });
            return result;
          }
          result.refused.push({ name: file.name, reason: '' });
        }
      }
      return result;
    },
  };
}
