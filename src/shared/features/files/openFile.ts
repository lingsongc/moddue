// Opens a file's contents: a PDF in Moddue's viewer, or outside it in a new tab or another app, and an image in the in-app
// preview. Contents that aren't on this device are downloaded first, after asking when
// File transfers is Wi‑Fi only and the device is on mobile data. Reports why a file can't be opened.
import { Capacitor } from '@capacitor/core';
import { FileOpener } from '@capacitor-community/file-opener';
import { transferPreference } from '../../shell/devicePreferences';
import { attachmentRepository } from './data-access/attachmentStore';
import type { FileContents, ListedFile } from './data-access/attachmentRepository';
import { fileKind } from './domain/attachment';
import { connectionType, transferAllowed } from './transfers/connection';
import type { DownloadResult } from './transfers/contentDownloads';
import { fileDownloads } from './transfers/downloadStore';

export type OpenResult = { outcome: 'view' } | { outcome: 'preview'; src: string; release(): void }
  | NeedsConfirm | { outcome: OpenFileProblem };
/** The size to download, to ask about first on mobile data. */
export type NeedsConfirm = { outcome: 'confirm'; size: number };
export type EnsuredContents = { outcome: 'ok'; contents: Extract<FileContents, { status: 'ok' }> } | NeedsConfirm | { outcome: OpenFileProblem };
export type OpenFileProblem = keyof typeof openFileMessages;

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

export const fileGoneMessage = 'This file was deleted, or hasn’t reached this device yet.';

const downloadOutcomes: Record<Exclude<DownloadResult['status'], 'done'>, OpenFileProblem> = {
  offline: 'offline', 'not-connected': 'not-connected', 'not-uploaded': 'not-uploaded', damaged: 'bad-download',
  failed: 'download-failed', full: 'full',
};

/** Brings a file's contents onto the device if needed: after asking on mobile data when File transfers is Wi‑Fi only
 *  (confirmed: the person already agreed), never on the web view. */
export async function ensureContents(file: ListedFile, { confirmed }: { confirmed: boolean }): Promise<EnsuredContents> {
  const { attachment } = file;
  if (file.onDevice) {
    const contents = await attachmentRepository.contents(file.attachment.id);
    if (contents.status === 'ok') return { outcome: 'ok', contents };
    if (contents.status !== 'missing') return { outcome: contents.status };
  }
  // Not here, or cleared since the file was listed.
  const allowed = transferAllowed(transferPreference(), await connectionType());
  if (allowed === 'offline') return { outcome: 'offline' };
  if (allowed === 'ask' && !confirmed) return { outcome: 'confirm', size: attachment.byteSize };
  const downloaded = await fileDownloads.download(attachment);
  if (downloaded.status === 'not-connected' && file.onDevice) return { outcome: 'missing' };
  if (downloaded.status !== 'done') return { outcome: downloadOutcomes[downloaded.status] };
  const contents = await attachmentRepository.contents(file.attachment.id);
  return contents.status === 'ok' ? { outcome: 'ok', contents } : { outcome: contents.status };
}

/** An address an image element can show; release it once the image is no longer shown. */
export function imageAddress(source: Extract<FileContents, { status: 'ok' }>['source']): { src: string; release(): void } {
  if (source.kind === 'path') return { src: Capacitor.convertFileSrc(source.uri), release() {} };
  const src = URL.createObjectURL(source.blob);
  return { src, release: () => URL.revokeObjectURL(src) };
}

/** Makes a file ready to look at in Moddue: a PDF in the viewer, an image in its preview.
 *  confirmed: the person already agreed to download on mobile data. */
export async function openFile(file: ListedFile, { confirmed = false } = {}): Promise<OpenResult> {
  try {
    const ready = await ensureContents(file, { confirmed });
    if (ready.outcome !== 'ok') return ready;
    const { source, mimeType } = ready.contents;
    return fileKind(mimeType) === 'image' ? { outcome: 'preview', ...imageAddress(source) } : { outcome: 'view' };
  } catch {
    return { outcome: 'failed' };
  }
}

/** Opens one file at a time for a page. Opening can wait for a download, so a file must not appear once another was opened or
 *  the page was left. A preview's image is released when it closes, or when its page is left. */
export function createFileOpener(onResult: (file: ListedFile, result: OpenResult) => void, open: typeof openFile = openFile) {
  let latest = 0;
  let release: (() => void) | null = null;
  const closePreview = () => {
    release?.();
    release = null;
  };
  return {
    async open(file: ListedFile, confirmed = false): Promise<void> {
      const opening = ++latest;
      const result = await open(file, { confirmed });
      if (opening !== latest) {
        if (result.outcome === 'preview') result.release();
        return;
      }
      if (result.outcome === 'preview') {
        closePreview();
        release = result.release;
      }
      onResult(file, result);
    },
    closePreview,
    leave(): void {
      latest += 1;
      closePreview();
    },
  };
}

/** Opens a PDF outside Moddue: in a new tab on the web, or in another app on Android. */
export async function openElsewhere(file: ListedFile): Promise<{ outcome: 'opened' } | NeedsConfirm | { outcome: OpenFileProblem }> {
  // Opened before any wait, while the press still counts; a tab opened later is blocked as a popup.
  const tab = Capacitor.isNativePlatform() ? null : window.open('', '_blank');
  try {
    const ready = await ensureContents(file, { confirmed: false });
    if (ready.outcome !== 'ok') {
      tab?.close();
      return ready;
    }
    const { source, mimeType } = ready.contents;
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

/** Saves a web address as a download under the file's name, without navigating away from the app. */
export function download(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}
