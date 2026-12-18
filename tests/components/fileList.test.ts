import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const file = (id: string, filename: string, mimeType: string | null, byteSize: number, onDevice = true): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: 'm', filename },
  version: mimeType ? { schemaVersion: 1, id: `${id}-v`, appDataId: 'data', attachmentId: id, mimeType, byteSize,
    contentHash: { algorithm: 'sha256', value: 'a'.repeat(64) }, contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z' } : null,
  onDevice, createdAt: 1_796_000_000,
});
const state = { files: [] as ListedFile[] };
Object.assign(globalThis, { fileListState: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/useFiles.ts')) return mock('export function useFiles() { return { query: { status: "loaded", value: globalThis.fileListState.files }, retry() {} }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = {};');
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export async function openFile() {}');
  return nextLoad(url, context);
} });
const { FileList } = await import('../../src/shared/features/files/components/FileList');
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
