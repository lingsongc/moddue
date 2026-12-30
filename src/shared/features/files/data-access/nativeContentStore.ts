// File contents in the Android app's private folder, one file per content reference. Writes cross the native bridge in
// 1 MiB base64 pieces, so a large file never travels as one string; reads and hashing go through the web view's file
// address instead of the bridge, and opening hands the viewer a path instead of bytes.
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { sha256Hex, StorageFullError, type AttachmentContentStore } from './attachmentContentStore';

const folder = 'attachments';
const directory = Directory.Data;
const pieceBytes = 1024 * 1024;
const path = (contentRef: string) => `${folder}/${contentRef}`;

/** Writes a file in pieces, after what it already holds unless first. */
export async function writePieces(file: { path: string; directory: Directory }, contents: Blob, first: boolean): Promise<void> {
  for (let offset = 0; offset === 0 || offset < contents.size; offset += pieceBytes) {
    const data = new Uint8Array(await contents.slice(offset, offset + pieceBytes).arrayBuffer()).toBase64();
    if (first && offset === 0) await Filesystem.writeFile({ ...file, data, recursive: true });
    else await Filesystem.appendFile({ ...file, data });
  }
}

export const isDeviceFull = (error: unknown) => error instanceof Error && /ENOSPC|No space left/i.test(error.message);

export function createNativeContentStore(): AttachmentContentStore {
  const stat = (contentRef: string) => Filesystem.stat({ path: path(contentRef), directory }).catch(() => null);
  const remove = (contentRef: string) => Filesystem.deleteFile({ path: path(contentRef), directory }).catch(() => undefined);

  const fileAddress = async (contentRef: string) => {
    const info = await stat(contentRef);
    return info ? Capacitor.convertFileSrc(info.uri) : null;
  };

  return {
    async append(contentRef, piece) {
      try {
        await writePieces({ path: path(contentRef), directory }, piece, !await stat(contentRef));
      } catch (error) {
        // Filesystem can't cut a file back, so a half-added piece stays; the download's hash check catches it.
        if (isDeviceFull(error)) throw new StorageFullError('download');
        throw error;
      }
    },
    async readRange(contentRef, start, end) {
      const address = await fileAddress(contentRef);
      if (!address || end <= start) return new Blob([]);
      const response = await fetch(address, { headers: { Range: `bytes=${start}-${end - 1}` } });
      const body = await response.blob();
      // Android answers a range from its start but on to the end of the file; a reply that ignores Range holds the whole file.
      return response.status === 206 ? body.slice(0, end - start) : body.slice(start, end);
    },
    async digest(contentRef) {
      const address = await fileAddress(contentRef);
      return address ? sha256Hex(await (await fetch(address)).blob()) : null;
    },
    async write(contentRef, contents) {
      try {
        await writePieces({ path: path(contentRef), directory }, contents, true);
      } catch (error) {
        await remove(contentRef);
        if (isDeviceFull(error)) throw new StorageFullError();
        throw error;
      }
    },
    async read(contentRef) {
      const info = await stat(contentRef);
      if (!info) return null;
      const { data } = await Filesystem.readFile({ path: path(contentRef), directory });
      return typeof data === 'string' ? new Blob([Uint8Array.fromBase64(data)]) : data;
    },
    remove,
    async list() {
      const result = await Filesystem.readdir({ path: folder, directory }).catch(() => ({ files: [] }));
      return result.files.filter(item => item.type === 'file').map(item => ({ contentRef: item.name, writtenAt: item.mtime }));
    },
    async size(contentRef) { return (await stat(contentRef))?.size ?? null; },
    async uri(contentRef) { return (await stat(contentRef))?.uri ?? null; },
  };
}
