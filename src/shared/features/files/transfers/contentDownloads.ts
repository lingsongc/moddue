// Downloads file contents from Drive: on demand when a file that isn't on this device is opened, and in the sync run for
// files kept available offline. It looks the contents up by their tags, takes them in 8 MiB ranges added to whatever
// earlier attempts left, and checks the whole against the version's size and SHA-256 before recording them as on this
// device. A copy with other bytes is removed and the next copy tried. Both kinds take the file's content lock, so an open
// waits for a background download of the same file and then carries on from what it left.
import type { Database } from '../../../data/sqlite/sqlTypes';
import { DriveTransportError, type DriveContentTransport, type DriveScope } from '../../../sync/drive/driveTransport';
import { StorageFullError, type AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { AttachmentVersionRecord } from '../domain/attachment';
import { availableOfflineVersions } from './contentCache';
import { withContentLock } from './contentLocks';
import type { TransferProgress } from './transferProgress';

export type DownloadResult = { status: 'done' } | { status: 'offline' | 'not-connected' | 'not-uploaded' | 'damaged' | 'failed' | 'full' };
type DownloaderOptions = {
  database: Database;
  contents: AttachmentContentStore;
  /** The signed-in Drive and this device's dataset in it, or null without a usable Google connection. */
  transport: () => Promise<{ transport: DriveContentTransport; scope: DriveScope } | null>;
  progress?: TransferProgress;
  onChange?: () => void;
};

const rangeBytes = 8 * 1024 * 1024;

class DatasetChangedError extends Error {}

export function createContentDownloader(options: DownloaderOptions) {
  const { database, contents, progress } = options;
  const running = new Map<string, Promise<DownloadResult>>();
  const fetchInto = (transport: DriveContentTransport, fileId: string, version: AttachmentVersionRecord) =>
    fetchRanges({ transport, contents, progress, fileId, version });
  const record = async (version: AttachmentVersionRecord, scope: DriveScope, fileId: string) => {
    await recordDownload(database, version, scope, fileId);
    options.onChange?.();
  };

  async function download(version: AttachmentVersionRecord): Promise<DownloadResult> {
    const { contentRef, byteSize, contentHash } = version;
    try {
      const opened = await options.transport();
      if (!opened) return { status: 'not-connected' };
      const { transport, scope } = opened;
      const copies = (await transport.findContent(scope, contentRef))
        .filter(copy => copy.size === byteSize && (copy.sha256 === null || copy.sha256 === contentHash.value));
      if (!copies.length) return { status: 'not-uploaded' };
      for (const copy of copies) {
        await fetchInto(transport, copy.id, version);
        if (await contents.digest(contentRef) === contentHash.value) {
          await record(version, scope, copy.id);
          return { status: 'done' };
        }
        await contents.remove(contentRef);
      }
      return { status: 'damaged' };
    } catch (error) {
      if (error instanceof StorageFullError) return { status: 'full' };
      if (error instanceof DriveTransportError && error.status === 0) return { status: 'failed' };
      if (error instanceof DriveTransportError && error.status === 401) return { status: 'not-connected' };
      if (error instanceof DriveTransportError || error instanceof DatasetChangedError) return { status: 'failed' };
      throw error;
    } finally {
      progress?.set(contentRef, null);
    }
  }

  return {
    download(version: AttachmentVersionRecord): Promise<DownloadResult> {
      const current = running.get(version.contentRef);
      if (current) return current;
      const started = withContentLock(version.contentRef, () => download(version)).finally(() => running.delete(version.contentRef));
      running.set(version.contentRef, started);
      return started;
    },
  };
}

type OfflineDownloaderOptions = {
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

const defaultBudget = 32 * 1024 * 1024;

/** Downloads, in a sync run, the contents of files kept available offline that aren't on this device, up to a byte budget. */
export function createOfflineDownloader(options: OfflineDownloaderOptions) {
  const { database, contents, transport, scope, progress } = options;
  const guard = options.guard ?? (async () => {});
  return {
    async run(): Promise<{ downloaded: number; more: boolean }> {
      const here = new Set((await database.query('SELECT content_ref FROM attachment_contents')).map(row => String(row.content_ref)));
      const missing = (await availableOfflineVersions(database, scope)).filter(version => !here.has(version.contentRef));
      if (!missing.length) return { downloaded: 0, more: false };
      const allowed = await options.allowed();
      if (allowed === 'ask') progress?.setWaitingForWifi(true);
      if (allowed !== 'yes') return { downloaded: 0, more: false };
      const allowance = { remaining: options.budgetBytes ?? defaultBudget };
      let downloaded = 0;
      for (const version of missing) {
        const outcome = await withContentLock(version.contentRef, () => fetchOne(version));
        if (outcome === 'downloaded') downloaded++;
        else if (outcome === 'more') return { downloaded, more: true };
        else if (outcome === 'stop') return { downloaded, more: false };
      }
      return { downloaded, more: false };

      // Downloads one file unless an open got it here first; 'stop' ends the run, 'more' leaves the rest for the next one.
      async function fetchOne(version: AttachmentVersionRecord): Promise<'downloaded' | 'skipped' | 'more' | 'stop'> {
        const { contentRef, byteSize, contentHash } = version;
        if (progress?.badDownload(contentRef)) return 'skipped';
        if ((await database.query('SELECT 1 FROM attachment_contents WHERE content_ref = ?', [contentRef])).length) return 'skipped';
        try {
          await guard();
          const copies = (await transport.findContent(scope, contentRef))
            .filter(copy => copy.size === byteSize && (copy.sha256 === null || copy.sha256 === contentHash.value));
          for (const copy of copies) {
            await guard();
            const complete = await fetchRanges({ transport, contents, progress, fileId: copy.id, version, allowance, guard });
            progress?.setNoSpace(contentRef, false);
            if (!complete) return 'more';
            if (await contents.digest(contentRef) === contentHash.value) {
              await recordDownload(database, version, scope, copy.id);
              options.onChange?.();
              return 'downloaded';
            }
            await contents.remove(contentRef);
          }
          if (copies.length) progress?.setBadDownload(contentRef, true);
          return 'skipped';
        } catch (error) {
          if (error instanceof StorageFullError) {
            progress?.setNoSpace(contentRef, true);
            return 'stop';
          }
          if (error instanceof DatasetChangedError) return 'stop';
          // Offline, rate limits and server errors wait for the next run; any other refusal skips this file for now.
          if (!(error instanceof DriveTransportError) || error.status === 401) throw error;
          return error.status === 0 || error.status === 429 || error.status >= 500 ? 'stop' : 'skipped';
        } finally {
          progress?.set(contentRef, null);
        }
      }
    },
  };
}

// Adds ranges to what earlier attempts left until the contents are whole, or the allowance runs out (returning false).
async function fetchRanges({ transport, contents, progress, fileId, version, allowance, guard }: {
  transport: DriveContentTransport; contents: AttachmentContentStore; progress?: TransferProgress; fileId: string;
  version: AttachmentVersionRecord; allowance?: { remaining: number }; guard?: () => Promise<void>;
}): Promise<boolean> {
  const { contentRef, byteSize } = version;
  let have = await contents.size(contentRef) ?? 0;
  if (have > byteSize) {
    await contents.remove(contentRef);
    have = 0;
  }
  while (have < byteSize) {
    if (allowance && allowance.remaining <= 0) return false;
    await guard?.();
    const piece = await transport.downloadRange(fileId, have, Math.min(have + rangeBytes, byteSize));
    await contents.append(contentRef, new Blob([piece]));
    have += piece.byteLength;
    if (allowance) allowance.remaining -= piece.byteLength;
    progress?.set(contentRef, { direction: 'down', fraction: have / byteSize });
  }
  return true;
}

// Records the contents as on this device, and as already in Drive, only while this device holds the same dataset.
async function recordDownload(database: Database, version: AttachmentVersionRecord, scope: DriveScope, fileId: string) {
  await database.transaction(async tx => {
    const [active] = await tx.query('SELECT id, generation FROM app_data');
    if (active?.id !== scope.appDataId || active.generation !== scope.generation) throw new DatasetChangedError();
    await tx.execute('INSERT OR REPLACE INTO attachment_contents (content_ref, byte_size, sha256, last_opened_at) VALUES (?, ?, ?, ?)',
      [version.contentRef, version.byteSize, version.contentHash.value, Date.now()]);
    await tx.execute(`INSERT OR REPLACE INTO attachment_uploads VALUES (?, ?, ?, ?, NULL, 'done', NULL)`,
      [scope.appDataId, scope.generation, version.contentRef, fileId]);
  });
}
