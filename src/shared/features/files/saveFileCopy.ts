// Download: saves a copy of a file outside Moddue, as a browser download on the web or through the system share sheet on
// Android, which only shares from the app's cache. A PDF can be saved with its annotations or without them. Contents not on this device are
// downloaded first, with the same question and messages as opening. Moddue forgets the copy once it is handed over.
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { CopyForm } from '../pdf/engine/annotatedCopy';
import type { ListedFile } from './data-access/attachmentRepository';
import { isDeviceFull, writePieces } from './data-access/nativeContentStore';
import { download, ensureContents, type openFileMessages } from './openFile';

/** copy-locked, copy-no-picture and copy-failed: the copy with annotations couldn't be made, without a password, without a picture that
 *  can't be had now, or at all. */
export type SaveCopyResult = { outcome: 'saved' | 'cancelled' } | { outcome: 'confirm'; size: number } | { outcome: 'copy-locked' | 'copy-no-picture' | 'copy-failed' }
  | { outcome: keyof typeof openFileMessages };
type SaveCopyOptions = { confirmed?: boolean; form?: CopyForm | 'plain'; password?: string | null; signal?: AbortSignal };

export const saveCopyLabel = Capacitor.isNativePlatform() ? 'Save or share' : 'Download';
const sharedFolder = 'shared';

export async function saveFileCopy(file: ListedFile, { confirmed = false, form = 'plain', password = null, signal }: SaveCopyOptions = {}): Promise<SaveCopyResult> {
  try {
    const ready = await ensureContents(file, { confirmed });
    if (ready.outcome !== 'ok') return ready;
    let { source } = ready.contents;
    if (form !== 'plain') {
      // Loaded when needed, because it brings the PDF library with it.
      const made = await import('../pdf/annotatedPdf').then(({ annotatedPdf }) => annotatedPdf(file.attachment.id, source, { form, password, confirmed }))
        .catch(() => ({ outcome: 'failed' as const }));
      if (made.outcome === 'password') return { outcome: 'copy-locked' };
      if (made.outcome === 'no-picture') return { outcome: 'copy-no-picture' };
      if (made.outcome === 'confirm') return made;
      if (made.outcome === 'failed') return { outcome: 'copy-failed' };
      if (made.outcome === 'ok') source = { kind: 'blob', blob: new Blob([made.bytes], { type: file.attachment.mimeType }) };
    }
    if (signal?.aborted) return { outcome: 'cancelled' };
    if (source.kind === 'blob' && !Capacitor.isNativePlatform()) {
      const url = URL.createObjectURL(source.blob);
      download(url, file.attachment.filename);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { outcome: 'saved' };
    }
    // Only the latest copy is kept, so earlier shares never pile up in the cache.
    await Filesystem.rmdir({ path: sharedFolder, directory: Directory.Cache, recursive: true }).catch(() => {});
    await Filesystem.mkdir({ path: sharedFolder, directory: Directory.Cache, recursive: true });
    const path = `${sharedFolder}/${file.attachment.filename.replace(/[/\\]/g, '-').replace(/^\.*$/, 'file')}`;
    if (source.kind === 'blob') await writePieces({ path, directory: Directory.Cache }, source.blob, true);
    const { uri } = source.kind === 'blob' ? await Filesystem.getUri({ path, directory: Directory.Cache })
      : await Filesystem.copy({ from: source.uri, to: path, toDirectory: Directory.Cache });
    if (signal?.aborted) return { outcome: 'cancelled' };
    try {
      await Share.share({ title: file.attachment.filename, files: [uri] });
    } catch (error) {
      if (!(error instanceof Error && /cancel/i.test(error.message))) throw error;
    }
    return { outcome: 'saved' };
  } catch (error) {
    return { outcome: isDeviceFull(error) ? 'full' : 'failed' };
  }
}
