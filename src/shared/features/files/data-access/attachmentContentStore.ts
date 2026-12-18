// Where file contents are kept on this device, apart from the database: the storage interface each platform implements,
// an in-memory store for tests, and the SHA-256 hash recorded for each version.
export interface AttachmentContentStore {
  /** Throws StorageFullError when the device has no room, keeping nothing of the write. */
  write(contentRef: string, contents: Blob): Promise<void>;
  read(contentRef: string): Promise<Blob | null>;
  /** Removing contents that are already gone is not an error. */
  remove(contentRef: string): Promise<void>;
  list(): Promise<{ contentRef: string; writtenAt: number }[]>;
  size(contentRef: string): Promise<number | null>;
  /** A native file path on Android, so a viewer can open it without reading it into the page; null on the web. */
  uri(contentRef: string): Promise<string | null>;
}

export class StorageFullError extends Error {
  constructor() {
    super('There isn’t enough space on this device to add this file.');
    this.name = 'StorageFullError';
  }
}

export function createMemoryContentStore(options: { capacity?: number; now?: () => number } = {}): AttachmentContentStore {
  const stored = new Map<string, { contents: Blob; writtenAt: number }>();
  const used = () => [...stored.values()].reduce((sum, item) => sum + item.contents.size, 0);
  return {
    async write(contentRef, contents) {
      if (options.capacity !== undefined && used() + contents.size > options.capacity) throw new StorageFullError();
      stored.set(contentRef, { contents, writtenAt: (options.now ?? Date.now)() });
    },
    async read(contentRef) { return stored.get(contentRef)?.contents ?? null; },
    async remove(contentRef) { stored.delete(contentRef); },
    async list() { return [...stored].map(([contentRef, { writtenAt }]) => ({ contentRef, writtenAt })); },
    async size(contentRef) { return stored.get(contentRef)?.contents.size ?? null; },
    async uri() { return null; },
  };
}

export async function sha256Hex(contents: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await contents.arrayBuffer());
  return new Uint8Array(digest).toHex();
}
