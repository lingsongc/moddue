// Saving to and adding from Google Drive from the press to the message at the end: access, the picker, the mobile data
// question and the copy itself, all as one held job, so nothing the user chose is dropped because another copy started.
import type { FileAccessAnswer } from '../../../sync/google/accountConnection';
import type { GoogleGrant } from '../../../sync/google/credentials';
import { DrivePickerError, type DrivePicker } from '../drivePicker';
import type { ListedFile } from '../data-access/attachmentRepository';
import type { transferAllowed } from './connection';
import type { createDriveCopies } from './driveCopies';
import type { createDriveImports } from './driveImports';
import { CancelledError, type DriveJob, type DriveJobRun } from './driveJob';
import { failureMessage, importMessage, saveMessage, type DriveMessage } from './driveMessages';

/** name is null for several files, whose size is their total. */
export type TransferRequest = { direction: 'up' | 'down'; name: string | null; size: number };
/** Asks the user about mobile data; false when they decline or can no longer be asked. */
export type AskTransfer = (request: TransferRequest) => Promise<boolean>;
export type DriveAction = 'save' | 'add';
/** What the page the user pressed on can ask. fileAccess offers to allow Drive files; the user then presses again. */
export type DriveQuestions = { transfer: AskTransfer; fileAccess(action: DriveAction): void };
/** The open folder, and how to name where a file is: its module, or General, and the folders above it, outermost first. */
export type DriveFolder = { moduleId: string | null; folderId: string | null; moduleName(moduleId: string | null): string; foldersOf(file: ListedFile): readonly { id: string; name: string }[] };
type DriveActionsOptions = {
  job: DriveJob;
  grant(): GoogleGrant | null;
  allowFiles(): Promise<FileAccessAnswer>;
  online(): boolean;
  /** Runs the work, or returns null without it while another tab is saving. */
  oneTab<T>(work: () => Promise<T>): Promise<T | null>;
  allowance(): Promise<ReturnType<typeof transferAllowed>>;
  picker: DrivePicker;
  copies: ReturnType<typeof createDriveCopies>;
  imports: ReturnType<typeof createDriveImports>;
  say(message: DriveMessage): void;
};

/** A copy's end when Drive files aren't allowed: a question rather than a message. */
const needsFileAccess = Symbol('needs file access');
type Ending = DriveMessage | typeof needsFileAccess | null;

const openFailed: DriveMessage = { message: 'Couldn’t open Google Drive. Try again.', tone: 'error' };
const blocked: DriveMessage = { message: 'Your browser blocked the Google Drive window. Allow pop-ups for Moddue, then try again.', tone: 'error' };
const stillRunning: DriveMessage = { message: 'Files are still being copied with Google Drive. Try again when that’s done.', tone: 'error' };
const otherTab: DriveMessage = { message: 'Files are being saved to Google Drive in another tab. Try again when that’s done.', tone: 'error' };

export function createDriveActions({ job, grant, allowFiles, online, oneTab, allowance, picker, copies, imports, say }: DriveActionsOptions) {
  // work returns what to say, or null for nothing. File access is asked for once the job is free, so the user can press again.
  const start = async (action: DriveAction, ask: DriveQuestions, work: (run: DriveJobRun) => Promise<Ending>) => {
    const outcome = await job.start<{ message: Ending }>(async run => {
      try {
        return { message: await work(run) };
      } catch (error) {
        if (error instanceof CancelledError) return { message: null };
        throw error;
      }
    });
    const message = outcome ? outcome.message : stillRunning;
    if (message === needsFileAccess) ask.fileAccess(action);
    else if (message) say(message);
  };

  // Null once the user has declined, or after saying the device is offline.
  const agree = async (run: DriveJobRun, ask: DriveQuestions, request: TransferRequest): Promise<{ confirmed: boolean } | null> => {
    const allowed = await allowance();
    if (allowed === 'offline') { say(failureMessage('offline')); return null; }
    if (allowed === 'yes') return { confirmed: false };
    return await run.orCancel(ask.transfer(request)) ? { confirmed: true } : null;
  };

  return {
    /** Call it straight from a press: a window opened after a wait is blocked. */
    allowFiles,

    /** name is the file's when a single file is saved, and null for a folder. */
    save(files: readonly ListedFile[], name: string | null, folder: DriveFolder, ask: DriveQuestions): Promise<void> {
      return start('save', ask, async run => {
        if (!online()) return failureMessage('offline');
        const access = grant();
        if (!access) return failureMessage('reconnect');
        if (access.fileAccess === false) return needsFileAccess;
        const size = files.reduce((sum, file) => sum + file.attachment.byteSize, 0);
        const agreed = await agree(run, ask, { direction: 'up', name, size });
        if (!agreed) return null;
        const result = await oneTab(() => copies.save(run, files, folder, agreed.confirmed));
        if (result?.stopped === 'not-allowed') return needsFileAccess;
        return result ? saveMessage(result, name) : otherTab;
      });
    },

    /** Call it straight from a press: a picker window opened after a wait is blocked. */
    add(folder: DriveFolder, ask: DriveQuestions): Promise<void> {
      return start('add', ask, async run => {
        if (!online()) return failureMessage('offline');
        const access = grant();
        if (!access) return failureMessage('reconnect');
        if (access.fileAccess === false) return needsFileAccess;
        let ids: string[];
        try {
          const picking = picker.pick(access, run.signal);
          run.step('add', 0, 0);
          ids = await run.orCancel(picking);
        } catch (error) {
          if (error instanceof CancelledError) throw error;
          return error instanceof DrivePickerError && error.reason === 'blocked' ? blocked : openFailed;
        }
        if (!ids.length) return null;
        const { files, refused, stopped } = await imports.check(run, ids);
        if (stopped === 'not-allowed') return needsFileAccess;
        if (stopped === 'failed') return openFailed;
        if (stopped || !files.length) return importMessage({ added: 0, refused, stopped });
        const size = files.reduce((sum, file) => sum + file.size, 0);
        const agreed = await agree(run, ask, { direction: 'down', name: files.length === 1 ? files[0].name : null, size });
        if (!agreed) return null;
        const result = await imports.run(run, files, { moduleId: folder.moduleId, folderId: folder.folderId }, agreed.confirmed);
        if (result.stopped === 'not-allowed' && !result.added) return needsFileAccess;
        return importMessage({ ...result, refused: [...refused, ...result.refused] });
      });
    },
  };
}
