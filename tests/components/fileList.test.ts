import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const file = (id: string, filename: string, mimeType: string | null, byteSize: number, onDevice = true, transfer: ListedFile['transfer'] = { kind: 'none' }): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: 'm', filename },
  version: mimeType ? { schemaVersion: 1, id: `${id}-v`, appDataId: 'data', attachmentId: id, mimeType, byteSize,
    contentHash: { algorithm: 'sha256', value: 'a'.repeat(64) }, contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z' } : null,
  onDevice, createdAt: 1_796_000_000, transfer,
});
const state = { files: [] as ListedFile[], progress: new Map<string, { direction: 'up' | 'down'; fraction: number }>(), waitingForWifi: false };
Object.assign(globalThis, { fileListState: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/useFiles.ts')) return mock('export function useFiles() { return { query: { status: "loaded", value: globalThis.fileListState.files }, retry() {} }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock(`export const attachmentRepository = {};
    export const transferProgress = { get: ref => globalThis.fileListState.progress.get(ref) ?? null,
      waitingForWifi: () => globalThis.fileListState.waitingForWifi, subscribe: () => () => {} };`);
  if (url.endsWith('/ActionMenu.tsx')) return mock(`import { createElement } from 'react';
    export function ActionMenu({ triggerLabel, items }) { return createElement('menu', { 'aria-label': triggerLabel }, items.map(item => createElement('li', { key: item.id }, item.label))); }`);
  if (url.endsWith('/DialogOrSheet.tsx')) return mock(`import { createElement } from 'react';
    export function DialogOrSheet({ title, children, footer, isOpen }) { return isOpen === false ? null : createElement('section', { 'aria-label': title }, createElement('h2', null, title), children, footer); }`);
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export async function openFile() {}');
  return nextLoad(url, context);
} });
const { FileList } = await import('../../src/shared/features/files/components/FileList');
const { DownloadConfirmDialog } = await import('../../src/shared/features/files/components/DownloadConfirmDialog');
hook.deregister();

const render = (files: ListedFile[]) => {
  state.files = files;
  return renderToStaticMarkup(createElement(FileList, { moduleId: 'm', presentation: 'sheet', title: 'Files' }));
};

test('each file shows its name, type, size and when it was added', () => {
  const html = render([file('a', 'Week 1 slides.pdf', 'application/pdf', 2516582), file('b', 'Board.png', 'image/png', 870400)]);
  assert.match(html, /Week 1 slides\.pdf/);
  assert.match(html, /PDF · 2\.4 MB · Added 1 Dec 2026/);
  assert.match(html, /Image · 850 KB/);
  assert.match(html, /aria-label="Actions for Board\.png"/);
});

test('a file whose contents are not here says so', () => {
  assert.match(render([file('a', 'Remote.pdf', 'application/pdf', 10, false)]), /Not on this device/);
  assert.match(render([file('b', 'Arriving.pdf', null, 0, false)]), /Not on this device/);
});

test('the folder offers Add file, and search and type filters once it has files', () => {
  const empty = render([]);
  assert.match(empty, /Add file/);
  assert.match(empty, /No files yet/);
  assert.doesNotMatch(empty, /Search files/);
  const full = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  assert.match(full, /Search files/);
  assert.match(full, /aria-label="File type"/);
});

test('uploads read as waiting, in progress, waiting for Wi‑Fi or failed, and a failed one offers Retry upload', () => {
  const waiting = file('a', 'a.pdf', 'application/pdf', 10, true, { kind: 'waiting' });
  assert.match(render([waiting]), /Waiting to upload/);
  state.progress.set('a-c', { direction: 'up', fraction: 0.4 });
  assert.match(render([waiting]), /Uploading 40%/);
  state.progress.clear();
  state.waitingForWifi = true;
  assert.match(render([waiting]), /Waiting for Wi‑Fi/);
  state.waitingForWifi = false;
  const full = render([file('b', 'b.pdf', 'application/pdf', 10, true, { kind: 'failed', quota: true })]);
  assert.match(full, /Upload failed · Drive storage is full/);
  assert.match(full, /Retry upload/);
  const failed = render([file('c', 'c.pdf', 'application/pdf', 10, true, { kind: 'failed', quota: false })]);
  assert.match(failed, /Upload failed/);
  assert.doesNotMatch(failed, /Drive storage is full/);
  assert.doesNotMatch(render([waiting]), /Retry upload/);
});

test('a download in progress shows how far it has got, and uploaded or local-only files show no transfer', () => {
  state.progress.set('d-c', { direction: 'down', fraction: 0.4 });
  assert.match(render([file('d', 'd.pdf', 'application/pdf', 10, false)]), /Downloading 40%/);
  state.progress.clear();
  const quiet = render([file('e', 'e.pdf', 'application/pdf', 10, true, { kind: 'done' }), file('f', 'f.pdf', 'application/pdf', 10)]);
  assert.doesNotMatch(quiet, /upload|Uploading|Waiting|Downloading/);
});

test('downloading on mobile data asks first with the file name and size', () => {
  const html = renderToStaticMarkup(createElement(DownloadConfirmDialog, { presentation: 'sheet', request: { name: 'notes_master.pdf', size: 697467 },
    onCancel() {}, onDownload() {} }));
  assert.match(html, /Download on mobile data\?/);
  assert.match(html, /notes_master\.pdf is 681 KB\. File transfers are set to Wi‑Fi only\./);
  assert.match(html, />Cancel</);
  assert.match(html, />Download</);
});
