// Uploads file contents to Drive during a sync run: the contents on this device of every file in the dataset, deleted
// ones included, each as one never-changed Drive file sent through a resumable session in 8 MiB pieces. A run
// sends up to its byte budget and reports whether more is left. An interrupted upload continues from what Drive holds;
// a dropped connection leaves it waiting, and a full Drive, refused access or changed local contents fail it until Retry.
import type { Database, SqlExecutor } from '../../../data/sqlite/sqlTypes';
import { createRecordDocumentStore } from '../../../sync/recordDocumentStore';
import { DriveTransportError, type DriveContentTransport, type DriveScope, type StoredContent, type UploadSession, type UploadStep } from '../../../sync/drive/driveTransport';
import { TransportSessionEndedError } from '../../../sync/drive/recordTransportStore';
import type { AttachmentRecord } from '../domain/attachment';
import type { AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { TransferProgress } from './transferProgress';

type UploaderOptions = {
  database: Database;
  contents: AttachmentContentStore;
  transport: DriveContentTransport;
  scope: DriveScope;
  allowed: () => Promise<'yes' | 'ask' | 'offline'>;
  budgetBytes?: number;
  progress?: TransferProgress;
  /** Throws TransportSessionEndedError once the run's session has ended; checked before each Drive request. */
  guard?: () => Promise<void>;
  onChange?: () => void;
};
type Queued = { attachment: AttachmentRecord; session: UploadSession | null };
type Outcome = 'done' | 'failed' | 'budget';

// The stored contents themselves can't be read, unlike a database or network problem that a later run may not meet.
class UnreadableContentsError extends Error {}

const MiB = 1024 * 1024;
export const uploadPieceBytes = 8 * MiB;
const defaultBudget = 32 * MiB;

export function createContentUploader(options: UploaderOptions) {
  const { database, contents, transport, scope, progress } = options;
  const guard = options.guard ?? (async () => {});
  const budget = options.budgetBytes ?? defaultBudget;
  let sent = 0;

  // Writes only while this device still holds the run's dataset, so a stale run records nothing.
  const write = (change: (tx: SqlExecutor) => Promise<void>) => database.transaction(async tx => {
    const [active] = await tx.query('SELECT id, generation FROM app_data');
    if (active?.id !== scope.appDataId || active.generation !== scope.generation) throw new TransportSessionEndedError();
    await change(tx);
  }).then(() => options.onChange?.());
  const key = [scope.appDataId, scope.generation];
  const saveSession = (contentRef: string, session: UploadSession) => write(tx => tx.execute(
    `INSERT INTO attachment_uploads VALUES (?, ?, ?, ?, ?, 'uploading', NULL)
     ON CONFLICT (app_data_id, generation, content_ref) DO UPDATE SET drive_file_id=excluded.drive_file_id, session_url=excluded.session_url,
       state='uploading', failure=NULL`, [...key, contentRef, session.fileId, session.url]));
  // A failure keeps the session still open on Drive, so Retry continues it; contents Drive holds wrongly start again.
  const finish = (contentRef: string, state: 'done' | 'failed', failure: 'quota' | 'denied' | 'damaged' | null, session: UploadSession | null) =>
    write(tx => tx.execute(
      `INSERT INTO attachment_uploads VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (app_data_id, generation, content_ref) DO UPDATE SET drive_file_id=excluded.drive_file_id,
         session_url=excluded.session_url, state=excluded.state, failure=excluded.failure`,
      [...key, contentRef, session?.fileId ?? null, state === 'failed' && failure !== 'damaged' ? session?.url ?? null : null, state, failure]));

  async function queue(): Promise<Queued[]> {
    const store = await createRecordDocumentStore(database, { appDataId: scope.appDataId, generation: scope.generation });
    const attachments = new Map((await store.list('attachment')).map(view => [view.record.contentRef, view.record]));
    const rows = await database.query(
      `SELECT c.content_ref, u.drive_file_id, u.session_url FROM attachment_contents c
       LEFT JOIN attachment_uploads u ON u.content_ref = c.content_ref AND u.app_data_id = ? AND u.generation = ?
       WHERE u.state IS NULL OR u.state = 'uploading' ORDER BY c.content_ref`, key);
    return rows.flatMap(row => {
      const attachment = attachments.get(String(row.content_ref));
      if (!attachment) return [];
      const session = row.session_url ? { fileId: String(row.drive_file_id), url: String(row.session_url) } : null;
      return [{ attachment, session }];
    });
  }

  // Confirms what Drive stored against the file; contents Drive holds differently fail rather than count as uploaded.
  async function confirm(attachment: AttachmentRecord, fileId: string, stored: StoredContent): Promise<Outcome> {
    const matches = stored.size === attachment.byteSize && (stored.sha256 === null || stored.sha256 === attachment.sha256);
    await finish(attachment.contentRef, matches ? 'done' : 'failed', matches ? null : 'damaged', { fileId, url: '' });
    return matches ? 'done' : 'failed';
  }

  // What Drive holds of an earlier upload, or null when its session can't be used any more. Google can refuse a
  // session without the headers a browser needs to show the reply, which looks the same as a dropped connection. So when
  // no reply comes, another request shows whether Drive can be reached, and the session is asked once more.
  async function savedSessionStatus(session: UploadSession, total: number): Promise<UploadStep | null> {
    const ended = (error: unknown) => error instanceof DriveTransportError && [400, 404, 410].includes(error.status);
    try {
      return await transport.uploadStatus(session, total);
    } catch (error) {
      if (ended(error)) return null;
      if (!(error instanceof DriveTransportError && error.status === 0)) throw error;
    }
    await guard();
    await transport.generateIds(1);
    await guard();
    try {
      return await transport.uploadStatus(session, total);
    } catch (error) {
      if (ended(error) || (error instanceof DriveTransportError && error.status === 0)) return null;
      throw error;
    }
  }

  async function upload(item: Queued): Promise<Outcome> {
    const { attachment } = item;
    const { contentRef, byteSize: total } = attachment;
    let session = item.session;
    let received = 0;
    if (session) {
      await guard();
      const step = await savedSessionStatus(session, total);
      if (step?.status === 'done') return confirm(attachment, session.fileId, step.stored);
      if (step) received = step.received;
      else session = item.session = null;
    }
    if (!session) {
      if (await readContents(contents.digest(contentRef)) !== attachment.sha256) {
        await finish(contentRef, 'failed', 'damaged', null);
        return 'failed';
      }
      await guard();
      const [fileId] = await transport.generateIds(1);
      session = await transport.startUpload(fileId, scope, { contentRef, mimeType: attachment.mimeType, size: total });
      item.session = session;
      await saveSession(contentRef, session);
    }
    while (received < total) {
      if (sent >= budget) return 'budget';
      await guard();
      const end = Math.min(received + uploadPieceBytes, total);
      const piece = await readContents(contents.readRange(contentRef, received, end));
      if (piece.size !== end - received) throw new UnreadableContentsError('Stored contents were read short');
      const step = await transport.uploadPiece(session, piece, received, total);
      sent += piece.size;
      if (step.status === 'done') return confirm(attachment, session.fileId, step.stored);
      received = step.received;
      progress?.set(contentRef, { direction: 'up', fraction: received / total });
    }
    await guard();
    const step = await transport.uploadStatus(session, total);
    return step.status === 'done' ? confirm(attachment, session.fileId, step.stored) : 'budget';
  }

  return {
    async run(): Promise<{ uploaded: number; more: boolean; waitingForWifi: boolean }> {
      const queued = await queue();
      const allowed = queued.length ? await options.allowed() : 'yes';
      progress?.setWaitingForWifi(allowed === 'ask');
      if (allowed !== 'yes') return { uploaded: 0, more: false, waitingForWifi: allowed === 'ask' };
      let uploaded = 0;
      let unexpected: { error: unknown } | null = null;
      for (const item of queued) {
        try {
          const outcome = await upload(item);
          if (outcome === 'done') uploaded++;
          if (outcome === 'budget') return { uploaded, more: true, waitingForWifi: false };
        } catch (error) {
          const failure = failureOf(error);
          if (!failure) {
            if (error instanceof DriveTransportError && transient(error)) return { uploaded, more: false, waitingForWifi: false };
            if (error instanceof DriveTransportError || error instanceof TransportSessionEndedError) throw error;
            // The file stays waiting for the next run, and the files after it still upload.
            unexpected ??= { error };
            continue;
          }
          await finish(item.attachment.contentRef, 'failed', failure, item.session);
        } finally {
          progress?.set(item.attachment.contentRef, null);
        }
      }
      if (unexpected) throw unexpected.error;
      return { uploaded, more: false, waitingForWifi: false };
    },
  };
}

function readContents<T>(reading: Promise<T>): Promise<T> {
  return reading.catch((error: unknown) => { throw new UnreadableContentsError('Stored contents couldn’t be read', { cause: error }); });
}

function transient(error: DriveTransportError): boolean {
  return error.status === 0 || error.status === 429 || error.status >= 500 || error.reason === 'rateLimitExceeded'
    || error.reason === 'userRateLimitExceeded';
}

// Failures of one file that won't clear by themselves, so the files after it still upload. An ended session and a 401 are
// left to the run, which stops or renews access; contents this device can't read fail as damaged, and other errors here
// leave the file waiting.
function failureOf(error: unknown): 'quota' | 'denied' | 'damaged' | null {
  if (error instanceof UnreadableContentsError) return 'damaged';
  if (!(error instanceof DriveTransportError)) return null;
  if (transient(error) || error.status === 401) return null;
  if (error.reason === 'storageQuotaExceeded') return 'quota';
  return error.status >= 400 && error.status < 500 ? 'denied' : null;
}
