// Save to Google Drive: puts ordinary copies of files in the module's subfolder of a Moddue folder in My Drive, inside
// folders like the ones they are in, in the same pieces sync uploads use. A copy already there is left alone and skipped, so repeating a save that stopped finishes
// it. A PDF with annotations is saved with its marks drawn in, as another copy whenever they have changed. Whether it may go on is
// checked before every piece.
import type { MyDriveTransport, DriveContentTransport } from '../../../sync/drive/driveTransport';
import type { AnnotationRecord } from '../../pdf/domain/annotation';
import { annotationsFingerprint } from '../../pdf/annotationsFingerprint';
import type { AnnotatedCopy } from '../../pdf/engine/annotatedCopy';
import { sha256Hex, StorageFullError, type AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { ListedFile } from '../data-access/attachmentRepository';
import { fileKind, type AttachmentRecord } from '../domain/attachment';
import { uploadPieceBytes } from './contentUploads';
import type { DriveFolder } from './driveActions';
import { createCopyGuard, type CopyGuard, type CopyGuardOptions } from './copyGuard';
import type { DriveJobRun } from './driveJob';
import { StoppedError, stopReason, type SaveFailure, type SaveResult } from './driveMessages';

type CopyTransport = MyDriveTransport & Pick<DriveContentTransport, 'uploadPiece' | 'uploadStatus'>;
type DriveCopiesOptions = CopyGuardOptions & {
  contents: AttachmentContentStore;
  /** Null without usable Google access. */
  connect(signal: AbortSignal): Promise<CopyTransport | null>;
  /** Brings the file's contents onto this device; any outcome but 'ok' means they can't be. */
  ensure(file: ListedFile, options: { confirmed: boolean }): Promise<{ outcome: string }>;
  /** A PDF's annotations as they are now. */
  annotationsOf(attachmentId: string): Promise<readonly AnnotationRecord[]>;
  /** The PDF, already on this device, with these annotations' marks drawn in. confirmed: pictures may be downloaded on mobile data. */
  draw(attachment: AttachmentRecord, annotations: readonly AnnotationRecord[], options: { confirmed: boolean }): Promise<AnnotatedCopy | { outcome: 'no-picture' }>;
  /** Today's date on this device, as YYYY-MM-DD. */
  today(): string;
};
/** What goes up: contents on this device, and what Drive is told the copy was made from. */
type Copy = Pick<AttachmentRecord, 'contentRef' | 'byteSize' | 'mimeType' | 'sha256' | 'filename'> & { copyOf: string };
type Uploaded = 'saved' | SaveFailure | 'failed';

export function createDriveCopies({ contents, connect, ensure, annotationsOf, draw, today, ...allowed }: DriveCopiesOptions) {
  async function upload(drive: CopyTransport, folderId: string, copy: Copy, guard: CopyGuard): Promise<boolean> {
    const { contentRef, byteSize: total, mimeType, sha256, filename, copyOf } = copy;
    if (await contents.digest(contentRef) !== sha256) return false;
    const session = await drive.startCopy(folderId, { name: filename, mimeType, size: total, copyOf });
    let received = 0;
    for (;;) {
      await guard.beforeTransfer();
      const step = received < total
        ? await drive.uploadPiece(session, await contents.readRange(contentRef, received, Math.min(received + uploadPieceBytes, total)), received, total)
        : await drive.uploadStatus(session, total);
      if (step.status === 'done') {
        if (step.stored.size === total && (step.stored.sha256 === null || step.stored.sha256 === sha256)) return true;
        // Left there, it would count as already saved next time.
        await drive.removeCopy(session.fileId);
        return false;
      }
      if (step.received <= received) return false;
      received = step.received;
    }
  }

  // The marked copy is stored only while it goes up. Cleanup removes one left behind if the app closes first.
  async function uploadMarked(drive: CopyTransport, folderId: string, attachment: AttachmentRecord, annotations: readonly AnnotationRecord[],
    copyOf: string, run: DriveJobRun, guard: CopyGuard, confirmed: boolean): Promise<Uploaded> {
    if (await contents.digest(attachment.contentRef) !== attachment.sha256) return 'failed';
    const made = await run.orCancel(draw(attachment, annotations, { confirmed }));
    if (made.outcome !== 'ok') return made.outcome === 'password' ? 'locked' : made.outcome === 'no-picture' ? made.outcome : 'not-made';
    const contentRef = crypto.randomUUID();
    const marked = new Blob([made.bytes], { type: attachment.mimeType });
    try {
      await contents.write(contentRef, marked);
      const filename = `${attachment.filename.replace(/\.pdf$/i, '')} (annotated ${today()}).pdf`;
      return await upload(drive, folderId, { contentRef, byteSize: marked.size, mimeType: attachment.mimeType, sha256: await sha256Hex(marked), filename, copyOf }, guard) ? 'saved' : 'failed';
    } catch (error) {
      if (error instanceof StorageFullError) return 'no-room';
      throw error;
    } finally {
      await contents.remove(contentRef).catch(() => {});
    }
  }

  return {
    /** confirmed: the user agreed to mobile data for the whole save. */
    async save(run: DriveJobRun, files: readonly ListedFile[], folder: Pick<DriveFolder, 'moduleName' | 'foldersOf'>, confirmed: boolean): Promise<SaveResult> {
      const result: SaveResult = { saved: 0, already: 0, failed: 0, stopped: null };
      const guard = createCopyGuard(allowed, run, confirmed);
      const failures = new Set<Uploaded>();
      const failedNames: string[] = [];
      const fail = (why: Uploaded, { attachment }: ListedFile) => { result.failed++; failures.add(why); failedNames.push(attachment.filename); };
      // Found or made once for the whole save.
      const driveFolders = new Map<string, string>();
      const folderFor = async (drive: CopyTransport, file: ListedFile): Promise<string> => {
        let parentId: string | null = null;
        const { moduleId } = file.attachment;
        for (const step of [{ name: 'Moddue' }, { name: folder.moduleName(moduleId), moduleId },
          ...folder.foldersOf(file).map(({ id, name }) => ({ name, moduleId, folderId: id }))]) {
          const key = 'folderId' in step ? `folder:${step.folderId}` : 'moduleId' in step ? `module:${step.moduleId ?? ''}` : 'root';
          const id: string = driveFolders.get(key) ?? await drive.ensureFolder({ ...step, parentId });
          driveFolders.set(key, id);
          parentId = id;
        }
        return parentId!;
      };
      for (const [index, file] of files.entries()) {
        run.step('save', index + 1, files.length);
        try {
          await guard.beforeTransfer();
          const drive = await connect(run.signal);
          if (!drive || drive.accountSub !== guard.account) throw new StoppedError('reconnect');
          const folderId = await folderFor(drive, file);
          const { attachment } = file;
          // Read once, so what is drawn is what the copy is tagged with.
          const annotations = fileKind(attachment.mimeType) === 'pdf' ? await annotationsOf(attachment.id) : [];
          const fingerprint = await annotationsFingerprint(annotations);
          const copyOf = fingerprint ? `${attachment.contentRef}:${fingerprint}` : attachment.contentRef;
          if (await drive.hasCopy(folderId, copyOf)) result.already++;
          else {
            const { outcome } = await run.orCancel(ensure(file, { confirmed }));
            const uploaded: Uploaded = outcome !== 'ok' ? outcome === 'full' ? 'no-room-first' : 'failed'
              : fingerprint ? await uploadMarked(drive, folderId, attachment, annotations, copyOf, run, guard, confirmed)
              : await upload(drive, folderId, { ...attachment, copyOf }, guard) ? 'saved' : 'failed';
            if (uploaded === 'saved') result.saved++;
            else fail(uploaded, file);
          }
        } catch (error) {
          result.stopped = run.cancelled() ? 'cancelled' : stopReason(error);
          if (!result.stopped) fail('failed', file);
        }
        if (result.stopped) {
          result.failed = files.length - result.saved - result.already;
          break;
        }
      }
      const [why] = failures;
      if (!result.stopped && failures.size === 1 && why !== 'saved' && why !== 'failed') result.reason = { why, names: failedNames };
      return result;
    },
  };
}
