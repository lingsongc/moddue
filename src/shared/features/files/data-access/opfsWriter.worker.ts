// Worker that writes one file's contents into OPFS through a synchronous access handle, in 1 MiB pieces: a whole file,
// removed again if the write fails, or a piece added at the end, cut back to the earlier size if it fails.
export type OpfsWriteRequest = { id: number; folder: string; contentRef: string; contents: Blob; mode: 'replace' | 'append' };
export type OpfsWriteResult = { id: number; outcome: 'written' | 'full' } | { id: number; outcome: 'failed'; message: string };

// The DOM library ships no worker-only OPFS types.
interface SyncAccessHandle {
  getSize(): number;
  truncate(size: number): void;
  write(buffer: Uint8Array, options: { at: number }): number;
  flush(): void;
  close(): void;
}
type SyncFileHandle = FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncAccessHandle> };

const pieceBytes = 1024 * 1024;

self.onmessage = async (event: MessageEvent<OpfsWriteRequest>) => {
  const { id, folder: folderName, contentRef, contents, mode } = event.data;
  let folder: FileSystemDirectoryHandle | undefined;
  let handle: SyncAccessHandle | undefined;
  let start = 0;
  try {
    folder = await (await navigator.storage.getDirectory()).getDirectoryHandle(folderName, { create: true });
    handle = await (await folder.getFileHandle(contentRef, { create: true }) as SyncFileHandle).createSyncAccessHandle();
    if (mode === 'append') start = handle.getSize();
    else handle.truncate(0);
    for (let offset = 0; offset < contents.size; offset += pieceBytes) {
      const piece = new Uint8Array(await contents.slice(offset, offset + pieceBytes).arrayBuffer());
      if (handle.write(piece, { at: start + offset }) !== piece.byteLength) throw new DOMException('Short write', 'QuotaExceededError');
    }
    handle.flush();
    handle.close();
    post({ id, outcome: 'written' });
  } catch (error) {
    if (mode === 'append' && handle) {
      try { handle.truncate(start); handle.flush(); } catch { /* The download's hash check catches what is left. */ }
    }
    handle?.close();
    if (mode === 'replace') await folder?.removeEntry(contentRef).catch(() => undefined);
    if (error instanceof DOMException && error.name === 'QuotaExceededError') post({ id, outcome: 'full' });
    else post({ id, outcome: 'failed', message: error instanceof Error ? error.message : 'Couldn’t store the file.' });
  }
};

function post(result: OpfsWriteResult) {
  self.postMessage(result);
}
