// How a save to or an add from Google Drive ended, what it then says, and why Drive stopped one.
import { DriveTransportError, isMissingFileAccess } from '../../../sync/drive/driveTransport';

export type DriveCopyFailure = 'offline' | 'mobile-data' | 'reconnect' | 'not-allowed' | 'full' | 'failed';
export type Stopped = DriveCopyFailure | 'cancelled' | null;
export type SaveResult = { saved: number; already: number; failed: number; stopped: Stopped;
  /** Why files failed and which, when it was the same for all of them and trying again won't help by itself. */
  reason?: { why: SaveFailure; names: string[] } };
/** no-room-first: contents not on this device couldn't be downloaded first. The others are about a copy with annotations. */
export type SaveFailure = 'no-room-first' | 'no-room' | 'locked' | 'no-picture' | 'not-made';
export type DriveMessage = { message: string; tone?: 'error' };

/** Thrown when the copy itself may not go on, rather than Drive refusing it. */
export class StoppedError extends Error {
  constructor(readonly reason: DriveCopyFailure) { super(`Drive copy stopped: ${reason}`); }
}

const failureMessages: Record<Exclude<DriveCopyFailure, 'failed'>, string> = {
  offline: 'You’re offline. Connect to use Google Drive.',
  'mobile-data': 'Stopped on mobile data, because File transfers are set to Wi‑Fi only. Try again to allow it.',
  reconnect: 'Reconnect Google in Account to use Google Drive.',
  'not-allowed': 'Moddue isn’t allowed to use Drive files. Allow it in Account, under Drive file access.',
  full: 'Your Google Drive is full.',
};

const saveFailures: Record<SaveFailure, { one: string; many: string }> = {
  'no-room-first': { one: 'There isn’t enough space on this device to download it first.', many: 'There isn’t enough space on this device to download them first.' },
  'no-room': { one: 'There isn’t enough space on this device to make a copy with its annotations.', many: 'There isn’t enough space on this device to make copies with their annotations.' },
  locked: { one: 'It’s protected with a password. To get it with its annotations, open it and download it from there.',
    many: 'They’re protected with passwords. To get them with their annotations, open each one and download it from there.' },
  'no-picture': { one: 'A picture on it isn’t on this device and couldn’t be downloaded. Try again later.', many: 'They have pictures that aren’t on this device and couldn’t be downloaded. Try again later.' },
  'not-made': { one: 'A copy with its annotations couldn’t be made. You can download it without them instead.', many: 'Copies with their annotations couldn’t be made. You can download them without annotations instead.' },
};

const count = (files: number) => files === 1 ? '1 file' : `${files} files`;

// Up to two names, then how many more; just the count when there are none.
function someNames(files: readonly (string | null)[]): string {
  const names = files.flatMap(name => name ?? []).slice(0, 2);
  const more = files.length - names.length;
  if (!names.length) return count(files.length);
  return more ? `${names.join(', ')} and ${more} more` : names.join(' and ');
}

/** The reason a whole copy can't go on, or null when only the file at hand failed. */
export function stopReason(error: unknown): DriveCopyFailure | null {
  if (error instanceof StoppedError) return error.reason;
  if (!(error instanceof DriveTransportError)) return null;
  if (error.status === 401) return 'reconnect';
  if (isMissingFileAccess(error)) return 'not-allowed';
  if (error.reason === 'storageQuotaExceeded') return 'full';
  if (error.status === 0) return globalThis.navigator?.onLine === false ? 'offline' : 'failed';
  return error.status === 429 || error.status >= 500 || error.reason !== undefined ? 'failed' : null;
}

export function failureMessage(failure: Exclude<DriveCopyFailure, 'failed'>): DriveMessage {
  return { message: failureMessages[failure], tone: 'error' };
}

/** name is the file's when a single file was saved, and null for a folder. A cancelled save says nothing. */
export function saveMessage({ saved, already, failed, stopped, reason }: SaveResult, name: string | null): DriveMessage | null {
  if (stopped === 'cancelled') return null;
  if (stopped && stopped !== 'failed') return failureMessage(stopped);
  if (failed) {
    if (!reason) return { message: `Couldn’t save ${count(failed)} to Google Drive. Try again.`, tone: 'error' };
    return { message: `Couldn’t save ${someNames(reason.names)} to Google Drive. ${saveFailures[reason.why][failed === 1 ? 'one' : 'many']}`, tone: 'error' };
  }
  if (name) return { message: saved ? `Saved ${name} to Google Drive.` : `${name} is already in Google Drive.` };
  if (!saved) return { message: 'These files are already in Google Drive.' };
  return { message: `Saved ${count(saved)} to Google Drive.${already ? ` ${already} ${already === 1 ? 'was' : 'were'} already there.` : ''}` };
}

/** name is null when Drive wouldn't even describe the file. */
export type RefusedFile = { name: string | null; reason: string };
export type ImportResult = { added: number; refused: RefusedFile[]; stopped: Stopped };

/** Null when nothing was picked or the add was cancelled. */
export function importMessage({ added, refused, stopped }: ImportResult): DriveMessage | null {
  if (stopped === 'cancelled') return null;
  if (stopped && stopped !== 'failed') {
    const { message } = failureMessage(stopped);
    return { message: added ? `Added ${count(added)} from Google Drive, then stopped. ${message}` : message, tone: 'error' };
  }
  if (refused.length) {
    const [{ reason }] = refused;
    const shared = reason && refused.every(file => file.reason === reason) ? ` ${reason}` : '';
    const others = added ? ` The other ${added} ${added === 1 ? 'was' : 'were'} added.` : '';
    return { message: `Couldn’t add ${someNames(refused.map(({ name }) => name))} from Google Drive.${shared}${others}`, tone: 'error' };
  }
  return added ? { message: `Added ${count(added)} from Google Drive.` } : null;
}
