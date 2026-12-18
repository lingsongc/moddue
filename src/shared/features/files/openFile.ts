// Opens a file's stored contents: a PDF in the browser's own viewer on the web or the device's PDF viewer on Android, and
// an image as a source for the in-app preview. Reports when the contents aren't on this device or are damaged.
import { Capacitor } from '@capacitor/core';
import { FileOpener } from '@capacitor-community/file-opener';
import { attachmentRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';
import { fileKind } from './domain/attachment';

export type OpenResult = { outcome: 'opened' } | { outcome: 'preview'; src: string; release(): void }
  | { outcome: 'missing' } | { outcome: 'damaged' } | { outcome: 'failed' };

export const openFileMessages = {
  missing: 'This file isn’t on this device yet.',
  damaged: 'This file is damaged on this device.',
  failed: 'Couldn’t open this file. Try again.',
} as const;

// A tab opened later than the press is blocked as a popup, so the web view opens it first and fills it in when ready.
export async function openFile(file: ListedFile): Promise<OpenResult> {
  if (!file.version || !file.onDevice) return { outcome: 'missing' };
  const tab = !Capacitor.isNativePlatform() && fileKind(file.version.mimeType) === 'pdf' ? window.open('', '_blank') : null;
  try {
    const contents = await attachmentRepository.contents(file.attachment.id);
    if (contents.status !== 'ok') {
      tab?.close();
      return { outcome: contents.status };
    }
    const { source, mimeType } = contents;
    if (fileKind(mimeType) === 'image') {
      tab?.close();
      if (source.kind === 'path') return { outcome: 'preview', src: Capacitor.convertFileSrc(source.uri), release() {} };
      const src = URL.createObjectURL(source.blob);
      return { outcome: 'preview', src, release: () => URL.revokeObjectURL(src) };
    }
    if (source.kind === 'path') {
      await FileOpener.open({ filePath: source.uri, contentType: mimeType });
      return { outcome: 'opened' };
    }
    const url = URL.createObjectURL(source.blob);
    if (tab) tab.location.href = url;
    else download(url, file.attachment.filename);
    // The tab has read the address by now; a minute leaves time for a slow start.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { outcome: 'opened' };
  } catch {
    tab?.close();
    return { outcome: 'failed' };
  }
}

// When the browser blocks the new tab, the PDF is saved instead, so the app never navigates away from itself.
function download(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}
