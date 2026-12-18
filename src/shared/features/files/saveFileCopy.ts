// Download: saves an ordinary copy of a file outside Moddue, as a browser download on the web or through the system share
// sheet on Android, which only shares from the app's cache. Contents not on this device are downloaded first, with the same
// question and messages as opening. Moddue forgets the copy once it is handed over.
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ListedFile } from './data-access/attachmentRepository';
import { download, ensureContents, type openFileMessages } from './openFile';

export type SaveCopyResult = { outcome: 'saved' } | { outcome: 'confirm'; size: number } | { outcome: keyof typeof openFileMessages };

export const saveCopyLabel = Capacitor.isNativePlatform() ? 'Save or share' : 'Download';
const sharedFolder = 'shared';

export async function saveFileCopy(file: ListedFile, { confirmed = false } = {}): Promise<SaveCopyResult> {
  try {
    const ready = await ensureContents(file, { confirmed });
    if (ready.outcome !== 'ok') return ready;
    const { source } = ready.contents;
    if (source.kind === 'blob') {
      const url = URL.createObjectURL(source.blob);
      download(url, file.attachment.filename);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { outcome: 'saved' };
    }
    // Only the latest copy is kept, so earlier shares never pile up in the cache.
    await Filesystem.rmdir({ path: sharedFolder, directory: Directory.Cache, recursive: true }).catch(() => {});
    await Filesystem.mkdir({ path: sharedFolder, directory: Directory.Cache, recursive: true });
    const name = file.attachment.filename.replace(/[/\\]/g, '-').replace(/^\.*$/, 'file');
    const { uri } = await Filesystem.copy({ from: source.uri, to: `${sharedFolder}/${name}`, toDirectory: Directory.Cache });
    try {
      await Share.share({ title: file.attachment.filename, files: [uri] });
    } catch (error) {
      if (!(error instanceof Error && /cancel/i.test(error.message))) throw error;
    }
    return { outcome: 'saved' };
  } catch {
    return { outcome: 'failed' };
  }
}
