// File contents in the Android app's private folder, one file per content reference. Writes cross the native bridge in
// 1 MiB base64 pieces, so a large file never travels as one string, and opening hands the viewer a path instead of bytes.
import { Directory, Filesystem } from '@capacitor/filesystem';
import { StorageFullError, type AttachmentContentStore } from './attachmentContentStore';

const folder = 'attachments';
const directory = Directory.Data;
const pieceBytes = 1024 * 1024;
const path = (contentRef: string) => `${folder}/${contentRef}`;

export function createNativeContentStore(): AttachmentContentStore {
  const stat = (contentRef: string) => Filesystem.stat({ path: path(contentRef), directory }).catch(() => null);
  const remove = (contentRef: string) => Filesystem.deleteFile({ path: path(contentRef), directory }).catch(() => undefined);

  return {
    async write(contentRef, contents) {
      try {
        for (let offset = 0; offset === 0 || offset < contents.size; offset += pieceBytes) {
          const data = new Uint8Array(await contents.slice(offset, offset + pieceBytes).arrayBuffer()).toBase64();
          if (offset === 0) await Filesystem.writeFile({ path: path(contentRef), directory, data, recursive: true });
          else await Filesystem.appendFile({ path: path(contentRef), directory, data });
        }
      } catch (error) {
        await remove(contentRef);
        if (error instanceof Error && /ENOSPC|No space left/i.test(error.message)) throw new StorageFullError();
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
