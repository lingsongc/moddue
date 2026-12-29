// File contents in the browser's private file storage (OPFS), one file per content reference in an attachments folder.
// Writes go through a worker, because synchronous access handles are the OPFS writer every supported browser has.
import { sha256Hex, StorageFullError, type AttachmentContentStore } from './attachmentContentStore';
import type { OpfsWriteRequest, OpfsWriteResult } from './opfsWriter.worker';

const folderName = 'attachments';

export function createOpfsContentStore(): AttachmentContentStore {
  let worker: Worker | undefined;
  let nextId = 0;
  const pending = new Map<number, (result: OpfsWriteResult) => void>();
  const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(folderName, { create: true });
  const file = async (contentRef: string) => {
    try {
      return await (await (await folder()).getFileHandle(contentRef)).getFile();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null;
      throw error;
    }
  };
  const writer = () => {
    if (worker) return worker;
    const started = new Worker(new URL('./opfsWriter.worker.ts', import.meta.url), { type: 'module', name: 'attachment-writer' });
    // A worker that broke answers nothing more, so its writes fail and the next write starts another.
    const discard = () => {
      if (worker !== started) return;
      worker = undefined;
      started.terminate();
      for (const [id, settle] of pending) settle({ id, outcome: 'failed', message: 'Couldn’t store the file.' });
      pending.clear();
    };
    started.onerror = discard;
    started.onmessageerror = discard;
    worker = started;
    worker.onmessage = (event: MessageEvent<OpfsWriteResult>) => {
      pending.get(event.data.id)?.(event.data);
      pending.delete(event.data.id);
    };
    return worker;
  };

  const send = async (contentRef: string, contents: Blob, mode: OpfsWriteRequest['mode']) => {
    const id = nextId++;
    const result = await new Promise<OpfsWriteResult>(resolve => {
      pending.set(id, resolve);
      writer().postMessage({ id, folder: folderName, contentRef, contents, mode } satisfies OpfsWriteRequest);
    });
    if (result.outcome === 'full') throw new StorageFullError(mode === 'append' ? 'download' : 'add');
    if (result.outcome === 'failed') throw new Error(result.message);
  };

  return {
    write: (contentRef, contents) => send(contentRef, contents, 'replace'),
    append: (contentRef, piece) => send(contentRef, piece, 'append'),
    read: file,
    async readRange(contentRef, start, end) { return (await file(contentRef) ?? new Blob([])).slice(start, end); },
    async digest(contentRef) {
      const stored = await file(contentRef);
      return stored ? sha256Hex(stored) : null;
    },
    async remove(contentRef) {
      try {
        await (await folder()).removeEntry(contentRef);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
      }
    },
    async list() {
      const items: { contentRef: string; writtenAt: number }[] = [];
      for await (const handle of (await folder()).values()) {
        if (handle.kind === 'file') items.push({ contentRef: handle.name, writtenAt: (await (handle as FileSystemFileHandle).getFile()).lastModified });
      }
      return items;
    },
    async size(contentRef) { return (await file(contentRef))?.size ?? null; },
    async uri() { return null; },
  };
}
