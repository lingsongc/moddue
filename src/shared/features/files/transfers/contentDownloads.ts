// Downloads a file's contents from Drive when it is opened on a device that doesn't have them. It looks the contents up
// by their tags, takes them in 8 MiB ranges added to whatever earlier attempts left, and checks the whole against the
// version's size and SHA-256 before recording them as on this device. A copy with other bytes is removed and the next
// copy tried. One download runs per file at a time.
import type { Database } from '../../../data/sqlite/sqlTypes';
import { DriveTransportError, type DriveContentTransport, type DriveScope } from '../../../sync/drive/driveTransport';
import { StorageFullError, type AttachmentContentStore } from '../data-access/attachmentContentStore';
import type { AttachmentVersionRecord } from '../domain/attachment';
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

  async function fetchInto(transport: DriveContentTransport, fileId: string, version: AttachmentVersionRecord) {
    const { contentRef, byteSize } = version;
    let have = await contents.size(contentRef) ?? 0;
    if (have > byteSize) {
      await contents.remove(contentRef);
      have = 0;
    }
    while (have < byteSize) {
      const piece = await transport.downloadRange(fileId, have, Math.min(have + rangeBytes, byteSize));
      await contents.append(contentRef, new Blob([piece]));
      have += piece.byteLength;
      progress?.set(contentRef, { direction: 'down', fraction: have / byteSize });
    }
  }

  // Records the contents as on this device, and as already in Drive, only while this device holds the same dataset.
  async function record(version: AttachmentVersionRecord, scope: DriveScope, fileId: string) {
    await database.transaction(async tx => {
      const [active] = await tx.query('SELECT id, generation FROM app_data');
      if (active?.id !== scope.appDataId || active.generation !== scope.generation) throw new DatasetChangedError();
      await tx.execute('INSERT OR REPLACE INTO attachment_contents (content_ref, byte_size, sha256) VALUES (?, ?, ?)',
        [version.contentRef, version.byteSize, version.contentHash.value]);
      await tx.execute(`INSERT OR REPLACE INTO attachment_uploads VALUES (?, ?, ?, ?, NULL, 'done', NULL)`,
        [scope.appDataId, scope.generation, version.contentRef, fileId]);
    });
    options.onChange?.();
  }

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
      const started = download(version).finally(() => running.delete(version.contentRef));
      running.set(version.contentRef, started);
      return started;
    },
  };
}
