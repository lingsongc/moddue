import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const file = (id: string, filename: string, moduleId: string | null = 'm'): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId, filename,
    mimeType: 'application/pdf', byteSize: 2048,
    sha256: 'a'.repeat(64), contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false },
  onDevice: true, createdAt: 1, transfer: { kind: 'none' }, availableOffline: null, links: 1, annotated: false,
});
const state = { linked: [] as ListedFile[], folders: new Map<string | null, ListedFile[]>(), added: [] as string[], folderId: null as string | null, linkFails: false };
Object.assign(globalThis, { linkedState: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/useLinkedFiles.ts')) return mock('export function useLinkedFiles() { return { query: { status: "loaded", value: { files: globalThis.linkedState.linked, connected: true } }, retry() {} }; }');
  if (url.endsWith('/useFiles.ts')) return mock('export function useFiles(moduleId) { return { query: { status: "loaded", value: { files: globalThis.linkedState.folders.get(moduleId) ?? [], availableOffline: false, connected: true } }, retry() {} }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock(`export const attachmentRepository = { add: async ({ id, filename, folderId }) => { globalThis.linkedState.added.push(filename); globalThis.linkedState.folderId = folderId; return { attachment: { id } }; } };
    export const linkRepository = { link: async () => { if (globalThis.linkedState.linkFails) throw new Error('The record is deleted.'); } };
    export const transferProgress = { get: () => null, waitingForWifi: () => false, noSpace: () => false, badDownload: () => false, subscribe: () => () => {} };`);
  if (url.endsWith('/useFileActions.tsx')) return mock('export function useFileActions() { return { problem: null, setProblem() {}, open() {}, saveCopy() {}, dialogs: null }; }');
  if (url.endsWith('/saveFileCopy.ts')) return mock('export const saveCopyLabel = "Download"; export const saveOriginalLabel = "Download original"; export const downloadEntries = file => [{ id: "download", label: "Download" }, ...file.annotated ? [{ id: "download-original", label: "Download original" }] : []];');
  if (url.endsWith('/ActionMenu.tsx')) return mock(`import { createElement } from 'react';
    export function ActionMenu({ triggerLabel, items }) { return createElement('menu', { 'aria-label': triggerLabel }, items.map(item => createElement('li', { key: item.id }, item.label))); }`);
  if (url.endsWith('/DialogOrSheet.tsx')) return mock(`import { createElement } from 'react';
    export function DialogOrSheet({ title, children, footer }) { return createElement('section', { 'aria-label': title }, createElement('h2', null, title), children, footer); }`);
  return nextLoad(url, context);
} });
const { LinkedFiles, AddFilesDialog, addFilesAndLink } = await import('../../src/shared/features/files/components/LinkedFiles');
hook.deregister();

const render = (type: 'task' | 'event' = 'task') => renderToStaticMarkup(createElement(LinkedFiles,
  { source: { type, id: 'x' }, moduleId: 'm', presentation: 'dialog', isDisabled: false }));
const menu = (html: string, label: string) => html.match(new RegExp(`<menu aria-label="${label}">(.*?)</menu>`))?.[1] ?? '';

test('a task’s linked files show as file rows under Files, with Add file', () => {
  state.linked = [file('a', 'Brief.pdf')];
  const html = render();
  assert.match(html, /<h3[^>]*>Files<\/h3>/);
  assert.match(html, /Brief\.pdf/);
  assert.match(html, />Add file</);
  state.linked = [];
  assert.match(render(), /No files linked/);
});

test('a linked file’s menu offers Open, Download and Remove from task, or Remove from event', () => {
  state.linked = [file('a', 'Brief.pdf')];
  assert.equal(menu(render(), 'Actions for Brief\\.pdf'), '<li>Open</li><li>Download</li><li>Remove from task</li>');
  assert.match(menu(render('event'), 'Actions for Brief\\.pdf'), /<li>Remove from event<\/li>$/);
});

test('Add files lists the folder’s and General’s files, ticked when linked, with New file and Done', () => {
  state.folders = new Map([['m', [file('a', 'Brief.pdf'), file('b', 'Slides.pdf')]], [null, [file('g', 'Handbook.pdf', null)]]]);
  const html = renderToStaticMarkup(createElement(AddFilesDialog, { source: { type: 'task', id: 'x' }, moduleId: 'm', presentation: 'dialog',
    linked: new Set(['a']), onClose() {} }));
  assert.match(html, /aria-label="Add files"/);
  assert.deepEqual([...html.matchAll(/(Brief|Slides|Handbook)\.pdf/g)].map(match => match[1]), ['Brief', 'Slides', 'Handbook']);
  const options = [...html.matchAll(/<div[^>]*role="option"[^>]*>/g)].map(match => /aria-selected="true"/.test(match[0]));
  assert.deepEqual(options, [true, false, false]);
  assert.match(html, />New file</);
  assert.match(html, />Done</);
});

test('New file that is added but can’t be linked says so, so trying again doesn’t add it twice', async () => {
  const pdf = new File(['pdf'], 'Brief.pdf', { type: 'application/pdf' });
  state.added = [];
  state.linkFails = false;
  assert.equal(await addFilesAndLink([pdf], { moduleId: 'm' }, { type: 'task', id: 'x' }), null);
  state.linkFails = true;
  assert.equal(await addFilesAndLink([pdf], { moduleId: 'm' }, { type: 'task', id: 'x' }),
    'Brief.pdf was added to the folder, but couldn’t be linked. Add it from the list instead.');
  assert.deepEqual(state.added, ['Brief.pdf', 'Brief.pdf']);
});

test('New file from a note goes in the note’s own folder', async () => {
  state.linkFails = false;
  await addFilesAndLink([new File(['pdf'], 'Slides.pdf', { type: 'application/pdf' })], { moduleId: 'm', folderId: 'week' }, { type: 'note', id: 'x' });
  assert.equal(state.folderId, 'week');
});

test('linked files are a grid named Linked files, one row per file', () => {
  state.linked = [file('a', 'Brief.pdf'), file('b', 'Slides.pdf')];
  const html = render();
  assert.match(html, /role="grid"[^>]*aria-label="Linked files"|aria-label="Linked files"[^>]*role="grid"/);
  assert.equal([...html.matchAll(/role="row"/g)].length, 2);
});
