// Save to Google Drive: puts ordinary copies of files in the module's subfolder of a Moddue folder in My Drive, in the
// same pieces sync uploads use. A copy already there is left alone and skipped, so repeating a save that stopped finishes
// it. Whether it may go on is checked before every piece.
import type { MyDriveTransport, DriveContentTransport } from '../../../sync/drive/driveTransport';
import type { AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import type { AttachmentVersionRecord } from '../domain/attachment';
import { uploadPieceBytes } from './contentUploads';
import { createCopyGuard, type CopyGuard, type CopyGuardOptions } from './copyGuard';
import type { DriveJobRun } from './driveJob';
import { StoppedError, stopReason, type SaveResult } from './driveMessages';

type CopyTransport = MyDriveTransport & Pick<DriveContentTransport, 'uploadPiece' | 'uploadStatus'>;
type DriveCopiesOptions = CopyGuardOptions & {
  contents: AttachmentContentStore;
  /** Null without usable Google access. */
  connect(signal: AbortSignal): Promise<CopyTransport | null>;
  /** Brings the file's contents onto this device; any outcome but 'ok' means they can't be. */
  ensure(file: ListedFile, options: { confirmed: boolean }): Promise<{ outcome: string }>;
};

export function createDriveCopies({ contents, connect, ensure, ...allowed }: DriveCopiesOptions) {
  async function upload(drive: CopyTransport, folderId: string, name: string, version: AttachmentVersionRecord, guard: CopyGuard): Promise<boolean> {
    const { contentRef, byteSize: total, mimeType, contentHash } = version;
    if (await contents.digest(contentRef) !== contentHash.value) return false;
    const session = await drive.startCopy(folderId, { name, mimeType, size: total, contentRef });
    let received = 0;
    for (;;) {
      await guard.beforeTransfer();
      const step = received < total
        ? await drive.uploadPiece(session, await contents.readRange(contentRef, received, Math.min(received + uploadPieceBytes, total)), received, total)
        : await drive.uploadStatus(session, total);
      if (step.status === 'done') {
        if (step.stored.size === total && (step.stored.sha256 === null || step.stored.sha256 === contentHash.value)) return true;
        // Left there, it would count as already saved next time.
        await drive.removeCopy(session.fileId);
        return false;
      }
      if (step.received <= received) return false;
      received = step.received;
    }
  }

  return {
    /** confirmed: the user agreed to mobile data for the whole save. */
    async save(run: DriveJobRun, files: readonly ListedFile[], folder: { moduleId: string | null; name: string }, confirmed: boolean): Promise<SaveResult> {
      const result: SaveResult = { saved: 0, already: 0, failed: 0, stopped: null };
      const guard = createCopyGuard(allowed, run, confirmed);
      let folderId: string | null = null;
      for (const [index, file] of files.entries()) {
        run.step('save', index + 1, files.length);
        try {
          await guard.beforeTransfer();
          const drive = await connect(run.signal);
          if (!drive || drive.accountSub !== guard.account) throw new StoppedError('reconnect');
          folderId ??= await drive.ensureFolder({ name: folder.name, moduleId: folder.moduleId,
            parentId: await drive.ensureFolder({ name: 'Moddue', parentId: null }) });
          const { version } = file;
          if (version && await drive.hasCopy(folderId, version.contentRef)) result.already++;
          else {
            const { outcome } = version ? await run.orCancel(ensure(file, { confirmed })) : { outcome: 'missing' };
            if (outcome === 'full') result.deviceFull = true;
            if (version && outcome === 'ok' && await upload(drive, folderId, file.attachment.filename, version, guard)) result.saved++;
            else result.failed++;
          }
        } catch (error) {
          result.stopped = run.cancelled() ? 'cancelled' : stopReason(error);
          if (!result.stopped) result.failed++;
        }
        if (result.stopped) {
          result.failed = files.length - result.saved - result.already;
          break;
        }
      }
      return result;
    },
  };
}
