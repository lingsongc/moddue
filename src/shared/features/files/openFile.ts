// Opens a file's contents: a PDF in the browser's own viewer on the web or the device's PDF viewer on Android, and an
// image as a source for the in-app preview. Contents that aren't on this device are downloaded first, after asking when
// File transfers is Wi‑Fi only and the device is on mobile data. Reports why a file can't be opened.
import { Capacitor } from '@capacitor/core';
import { FileOpener } from '@capacitor-community/file-opener';
import { transferPreference } from '../../shell/devicePreferences';
import { attachmentRepository } from './data-access/attachmentStore';
import type { ListedFile } from './data-access/attachmentRepository';
import { fileKind } from './domain/attachment';
import { connectionType, transferAllowed } from './transfers/connection';
import type { DownloadResult } from './transfers/contentDownloads';
import { fileDownloads } from './transfers/downloadStore';

export type OpenResult = { outcome: 'opened' } | { outcome: 'preview'; src: string; release(): void }
  | { outcome: 'confirm'; size: number } | { outcome: keyof typeof openFileMessages };

export const openFileMessages = {
  missing: 'This file isn’t on this device yet.',
  damaged: 'This file is damaged on this device.',
  failed: 'Couldn’t open this file. Try again.',
  offline: 'You’re offline. Connect to download this file.',
  'not-connected': 'Connect Google in Account to download this file.',
  'not-uploaded': 'This file hasn’t finished uploading from another device yet.',
  'bad-download': 'This file couldn’t be downloaded correctly. Try again later.',
  'download-failed': 'Couldn’t download this file. Try again.',
  full: 'There isn’t enough space on this device to download this file.',
} as const;

const downloadOutcomes: Record<Exclude<DownloadResult['status'], 'done'>, keyof typeof openFileMessages> = {
  offline: 'offline', 'not-connected': 'not-connected', 'not-uploaded': 'not-uploaded', damaged: 'bad-download',
  failed: 'download-failed', full: 'full',
};

// A tab opened later than the press is blocked as a popup, so the web view opens it first and fills it in when ready.
// confirmed: the person already agreed to download on mobile data.
export async function openFile(file: ListedFile, { confirmed = false } = {}): Promise<OpenResult> {
  const { version } = file;
  if (!version) return { outcome: 'missing' };
  // Opened before any wait, while the press still counts; the web view never asks about mobile data.
  const tab = !Capacitor.isNativePlatform() && fileKind(version.mimeType) === 'pdf' ? window.open('', '_blank') : null;
  if (!file.onDevice) {
    const allowed = transferAllowed(transferPreference(), await connectionType());
    if (allowed === 'offline' || (allowed === 'ask' && !confirmed)) tab?.close();
    if (allowed === 'offline') return { outcome: 'offline' };
    if (allowed === 'ask' && !confirmed) return { outcome: 'confirm', size: version.byteSize };
  }
  try {
    if (!file.onDevice) {
      const downloaded = await fileDownloads.download(version);
      if (downloaded.status !== 'done') {
        tab?.close();
        return { outcome: downloadOutcomes[downloaded.status] };
      }
    }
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
