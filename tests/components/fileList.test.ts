import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import type { ListedNote } from '../../src/shared/features/notes/data-access/noteRepository';
import type { FolderRecord } from '../../src/shared/features/notes/domain/note';
import { folderRecord, listedNote, notesLibrary } from '../helpers/notesLibrary';
import { itemClipboard } from '../../src/shared/features/notes/itemClipboard';
import { setNotesFileView } from '../../src/shared/shell/devicePreferences';

const file = (id: string, filename: string, mimeType: string, byteSize: number, onDevice = true, transfer: ListedFile['transfer'] = { kind: 'none' },
  availableOffline: ListedFile['availableOffline'] = null): ListedFile => ({
  attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: 'm', filename,
    mimeType, byteSize,
    sha256: 'a'.repeat(64), contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false },
  onDevice, createdAt: 1_796_000_000, transfer, availableOffline, links: 0, annotated: false,
});
const state = { files: [] as ListedFile[], folders: [] as FolderRecord[], notes: [] as ListedNote[], progress: new Map<string, { direction: 'up' | 'down'; fraction: number }>(), waitingForWifi: false,
  folderOffline: false, job: null as { kind: 'save' | 'add'; current: number; total: number } | null, noSpace: new Set<string>(), badDownload: new Set<string>(), connected: true };
Object.assign(globalThis, { fileListState: state });
Object.assign(globalThis, { fileListQuery: () => notesLibrary({ files: state.files, folders: state.folders, notes: state.notes, connected: state.connected,
  offlineModules: state.folderOffline ? ['m'] : [] }) });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/localQueries.ts') || url.endsWith('/localQueries.tsx')) return mock('export function useLocalQuery([key]) { return { query: { status: "loaded", value: globalThis.fileListQuery(key) }, retry() {} }; }');
  // Without a page to measure no row would be on screen, so every row is drawn.
  if (url.endsWith('/LongFileGrid.tsx')) return mock('export { FileGrid as LongFileGrid } from "./FileRow";');
  if (url.endsWith('/noteStore.ts')) return mock('export const folderRepository = {}, noteRepository = {}, itemMover = {}; export const onNoteTextChange = () => () => {};');
  if (url.endsWith('/attachmentStore.ts')) return mock(`export const attachmentRepository = {};
    export const transferProgress = { get: ref => globalThis.fileListState.progress.get(ref) ?? null,
      waitingForWifi: () => globalThis.fileListState.waitingForWifi, noSpace: ref => globalThis.fileListState.noSpace.has(ref),
      badDownload: ref => globalThis.fileListState.badDownload.has(ref),
      subscribe: () => () => {} };`);
  if (url.endsWith('/driveCopyStore.ts')) return mock(`export const driveJob = { progress: () => globalThis.fileListState.job, busy: () => globalThis.fileListState.job !== null, subscribe: () => () => {}, cancel() {} };
    export const driveActions = {};`);
  if (url.endsWith('/accountConnectionStore.ts')) return mock('export const accountConnection = {};');
  if (url.endsWith('/ActionMenu.tsx')) return mock(`import { createElement } from 'react';
    const entries = items => items.map(item => createElement('li', { key: item.id, 'aria-disabled': item.isDisabled || undefined }, item.label,
      item.children && createElement('ul', { 'aria-label': item.label }, entries(item.children))));
    export function ActionMenu({ triggerLabel, items }) { return createElement('menu', { 'aria-label': triggerLabel }, entries(items)); }
    export function ContextMenu() { return null; }`);
  if (url.endsWith('/DialogOrSheet.tsx')) return mock(`import { createElement } from 'react';
    export function DialogOrSheet({ title, children, footer, isOpen }) { return isOpen === false ? null : createElement('section', { 'aria-label': title }, createElement('h2', null, title), children, footer); }`);
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export function imageAddress() {} export async function openFile() {}');
  if (url.endsWith('/LinkToDialog.tsx')) return mock('export function LinkToDialog() { return null; }');
  if (url.endsWith('/saveFileCopy.ts')) return mock('export const saveCopyLabel = "Download"; export const saveOriginalLabel = "Download original"; export const downloadEntries = file => [{ id: "download", label: "Download" }, ...file.annotated ? [{ id: "download-original", label: "Download original" }] : []]; export async function saveFileCopy() {}');
  return nextLoad(url, context);
} });
const { FileList } = await import('../../src/shared/features/files/components/FileList');
const { DownloadConfirmDialog } = await import('../../src/shared/features/files/components/DownloadConfirmDialog');
hook.deregister();

const render = (files: ListedFile[], viewChoice = false) => {
  state.files = files;
  return renderToStaticMarkup(createElement(FileList, { moduleId: 'm', presentation: 'sheet', title: 'Notes and files', viewChoice }));
};

test('each file shows its name, size and added date without a repeated type label', () => {
  const html = render([file('a', 'Week 1 slides.pdf', 'application/pdf', 2516582), file('b', 'Board.png', 'image/png', 870400)]);
  assert.match(html, /Week 1 slides\.pdf/);
  assert.match(html.replace(/<[^>]*>/g, ''), /2\.4 MB · Added 1 Dec 2026/);
  assert.match(html, /850 KB/);
  assert.doesNotMatch(html, /(?:PDF|Image) ·/);
  assert.match(html, /aria-label="Actions for Board\.png"/);
});

test('a Notes toolbar offers search, type filters, view choice and creation actions once', () => {
  const html = render([file('a', 'Lecture.pdf', 'application/pdf', 500)], true);
  assert.equal((html.match(/aria-label="Search notes and files"/g) ?? []).length, 1);
  assert.equal((html.match(/aria-label="Kind"/g) ?? []).length, 1, (html.match(/<[^>]*aria-label="Kind"[^>]*>/g) ?? []).join('\n'));
  assert.equal((html.match(/aria-label="File view"/g) ?? []).length, 1);
  assert.match(menu(html, 'Add to notes'), /New note.*Add file.*New folder/);
  assert.doesNotMatch(html, /aria-label="Folder actions"/);
});

test('the overview offers one view choice, file search and kind filters', () => {
  state.files = [{ ...file('a', 'Lecture.pdf', 'application/pdf', 500), attachment: { ...file('a', 'Lecture.pdf', 'application/pdf', 500).attachment, moduleId: null } }];
  const html = renderToStaticMarkup(createElement(FileList, { moduleId: null, presentation: 'sheet', viewChoice: true,
    overview: () => createElement('section', { 'aria-label': 'Folders' }, 'Course folders') }));
  assert.equal((html.match(/role="tablist"/g) ?? []).length, 1);
  assert.match(html, /aria-label="Notes view"/);
  assert.match(html, /aria-label="Kind"/);
  assert.doesNotMatch(html, /<h2/);
  assert.match(html, /Course folders/);
  assert.match(html, /Lecture.pdf/);
  assert.match(html, /aria-label="Search notes and files"/);
});

test('every Notes folder keeps creation and kind filters available when empty, in either mode', () => {
  try {
    for (const mode of ['grid', 'list'] as const) {
      setNotesFileView(mode);
      for (const folderId of [null, 'inner']) {
        state.files = [];
        const html = renderToStaticMarkup(createElement(FileList, { moduleId: 'm', folderId, presentation: 'sheet', viewChoice: true }));
        assert.match(html, /aria-label="Search notes and files"/);
        assert.match(html, /aria-label="Kind"/);
        const add = menu(html, 'Add to notes');
        assert.match(add, /New note.*Add file.*Add from Google Drive.*New folder.*Save folder to Google Drive.*Make available offline/);
        assert.doesNotMatch(html, /aria-label="Folder actions"/);
      }
    }
  } finally { setNotesFileView('list'); }
});

test('the add menu offers Paste only while something is cut or copied', () => {
  assert.doesNotMatch(menu(render([], true), 'Add to notes'), /Paste/);
  itemClipboard.set('copy', [{ type: 'note', id: 'n' }]);
  try {
    assert.match(menu(render([], true), 'Add to notes'), /Paste/);
  } finally { itemClipboard.clear(); }
});

test('the overview’s add menu leaves out what keeps one whole folder', () => {
  state.files = [];
  const html = renderToStaticMarkup(createElement(FileList, { moduleId: null, presentation: 'sheet', viewChoice: true, overview: () => null }));
  assert.match(menu(html, 'Add to notes'), /Add from Google Drive/);
  assert.doesNotMatch(menu(html, 'Add to notes'), /offline|Save folder/);
});

test('kind chips are independent toggles with no All option', () => {
  const html = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  assert.equal((html.match(/aria-pressed="false"/g) ?? []).length, 3);
  assert.match(html, />Notes</);
  assert.match(html, />PDFs</);
  assert.match(html, />Images</);
  assert.doesNotMatch(html, />All</);
});

test('Notes folders offer named Grid/List icon tabs while ordinary file sections keep their list', () => {
  const plain = render([]);
  assert.doesNotMatch(plain, /aria-label="File view"/);
  const notes = render([], true);
  assert.match(notes, /aria-label="File view"/);
  assert.match(notes, /aria-label="Grid"/);
  assert.match(notes, /aria-label="List"/);
  assert.match(notes, /No notes or files yet/);
});

test('both file modes retain one collection, full descriptions, unavailable content and the same actions', () => {
  const files = [file('a', 'Lecture.pdf', 'application/pdf', 500, true, { kind: 'failed', quota: true }, 'file'),
    file('b', 'Arriving.png', 'image/png', 10, false)];
  try {
    for (const mode of ['grid', 'list'] as const) {
      setNotesFileView(mode);
      const html = render(files, true);
      assert.equal((html.match(/role="grid"/g) ?? []).length, 1);
      assert.equal((html.match(/aria-label="Actions for Lecture\.pdf"/g) ?? []).length, 1);
      assert.match(html, /Upload failed · Drive storage is full/);
      assert.match(html, /Available offline/);
      assert.match(html, /Not on this device/);
      assert.match(menu(html, 'Actions for Lecture\\.pdf'), /Open.*Download.*Retry upload.*Rename.*Organise.*Link to….*Delete/);
    }
  } finally { setNotesFileView('list'); }
});

test('a file whose contents are not here says so', () => {
  assert.match(render([file('a', 'Remote.pdf', 'application/pdf', 10, false)]), /Not on this device/);
});

test('the folder offers New note and Add file, and search and type filters once it has files', () => {
  const empty = render([]);
  assert.match(empty, /New note/);
  assert.match(empty, /Add file/);
  assert.match(empty, /No notes or files yet/);
  assert.doesNotMatch(empty, /Search notes and files/);
  const full = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  assert.match(full, /Search notes and files/);
  assert.match(full, /aria-label="Kind"/);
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
  const html = renderToStaticMarkup(createElement(DownloadConfirmDialog, { presentation: 'sheet', request: { direction: 'down', name: 'notes_master.pdf', size: 697467 },
    onCancel() {}, onConfirm() {} }));
  assert.match(html, /Download on mobile data\?/);
  assert.match(html, /notes_master\.pdf is 681 KB\. File transfers are set to Wi‑Fi only\./);
  assert.match(html, />Cancel</);
  assert.match(html, />Download</);
});

const menu = (html: string, label: string) => html.match(new RegExp(`<menu aria-label="${label}">(.*?)</menu>`))?.[1] ?? '';

test('a file’s menu offers Make available offline, or Remove offline access once it is', () => {
  const off = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  assert.match(menu(off, 'Actions for a\\.pdf'), /Make available offline/);
  assert.doesNotMatch(off, /Available offline/);
  const on = render([file('a', 'a.pdf', 'application/pdf', 10, true, { kind: 'none' }, 'file')]);
  assert.match(menu(on, 'Actions for a\\.pdf'), /Remove offline access/);
  assert.match(on, /Available offline/);
});

test('a file in an available-offline folder offers neither, and the folder menu offers Remove offline access', () => {
  assert.match(menu(render([]), 'Folder actions'), /Make available offline/);
  state.folderOffline = true;
  const html = render([file('a', 'a.pdf', 'application/pdf', 10, true, { kind: 'none' }, 'folder')]);
  state.folderOffline = false;
  assert.match(menu(html, 'Folder actions'), /Remove offline access/);
  assert.doesNotMatch(menu(html, 'Actions for a\\.pdf'), /offline/);
  assert.match(html, /Available offline/);
});

test('an available-offline file not on this device says it is waiting to download, or that there is no space', () => {
  const waiting = file('a', 'a.pdf', 'application/pdf', 10, false, { kind: 'none' }, 'file');
  assert.match(render([waiting]), /Waiting to download/);
  state.waitingForWifi = true;
  assert.match(render([waiting]), /Waiting for Wi‑Fi/);
  state.waitingForWifi = false;
  state.noSpace.add('a-c');
  assert.match(render([waiting]), /Not enough space to keep offline/);
  state.noSpace.clear();
  assert.match(render([file('b', 'b.pdf', 'application/pdf', 10, false)]), /Not on this device/);
});

test('an available-offline file not on this device says so plainly without Google, and says when its download was bad', () => {
  const kept = file('a', 'a.pdf', 'application/pdf', 10, false, { kind: 'none' }, 'file');
  state.connected = false;
  const html = render([kept]);
  state.connected = true;
  assert.match(html, /Not on this device/);
  assert.doesNotMatch(html, /Waiting to download/);
  state.badDownload.add('a-c');
  assert.match(render([kept]), /Couldn’t download correctly/);
  state.badDownload.clear();
});

test('each file’s menu offers Download right after Open', () => {
  const html = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  assert.match(menu(html, 'Actions for a\\.pdf'), /<li>Open<\/li><li>Download<\/li>/);
});

test('a file with links says how many, and its menu offers Link to…', () => {
  const linked = (links: number) => ({ ...file('a', 'a.pdf', 'application/pdf', 10), links });
  assert.doesNotMatch(render([linked(0)]).replace(/<[^>]*>/g, ''), / · \d+ links?/);
  assert.match(render([linked(1)]).replace(/<[^>]*>/g, ''), / · 1 link/);
  assert.match(render([linked(2)]).replace(/<[^>]*>/g, ''), / · 2 links/);
  assert.match(menu(render([linked(0)]), 'Actions for a\\.pdf'), /Download.*Link to…/);
});

test('folders, notes and files are one grid with a row each, holding its actions', () => {
  state.folders = [folderRecord('w3', 'm', 'Week 3')];
  state.notes = [listedNote('n', 'm', 'Lecture note', 'w3'), listedNote('n2', 'm', 'Summary')];
  const html = render([file('a', 'a.pdf', 'application/pdf', 10)]);
  state.folders = [];
  state.notes = [];
  assert.equal((html.match(/role="grid"/g) ?? []).length, 1);
  const rows = [...html.matchAll(/<div[^>]*role="row"[^>]*>(.*?)<\/menu>/g)].map(match => match[1]);
  assert.equal(rows.length, 3);
  assert.match(rows[0], /Week 3.*Folder · 1 item.*aria-label="Actions for Week 3"/);
  assert.match(rows[1], /Summary.*aria-label="Actions for Summary"/);
  assert.match(rows[2], /a\.pdf.*aria-label="Actions for a\.pdf"/);
  assert.doesNotMatch(html, /Lecture note/);
});

test('each row is described by its size, date and upload state, so screen readers hear more than the name', () => {
  const html = render([file('a', 'a.pdf', 'application/pdf', 2516582, true, { kind: 'failed', quota: false })]);
  const row = html.match(/<div[^>]*role="row"[^>]*>/)?.[0] ?? '';
  const described = row.match(/aria-(?:labelledby|describedby)="([^"]+)"/g)?.join(' ') ?? '';
  const ids = [...described.matchAll(/="([^"]+)"/g)].flatMap(match => match[1].split(' '));
  const texts = ids.map(id => html.match(new RegExp(`id="${id}"[^>]*>(.*?)</span>`))?.[1] ?? '').join(' ');
  assert.match(texts, /2\.4 MB · Added 1 Dec 2026 · Upload failed/);
});

test('Google Drive actions show only with an account linked', () => {
  const files = [file('a', 'a.pdf', 'application/pdf', 10)];
  const linked = render(files);
  assert.match(menu(linked, 'Actions for a\\.pdf'), /Download.*Save to Google Drive/);
  assert.match(menu(linked, 'Folder actions'), /Add from Google Drive.*Save folder to Google Drive/);
  state.connected = false;
  try {
    assert.doesNotMatch(render(files), /Google Drive/);
  } finally { state.connected = true; }
});

test('an empty folder can’t be saved, and nothing else can start while a copy runs', () => {
  const disabled = (html: string, label: string) => new RegExp(`<li aria-disabled="true">${label}</li>`).test(html);
  const empty = menu(render([]), 'Folder actions');
  assert.ok(disabled(empty, 'Save folder to Google Drive'));
  assert.ok(!disabled(empty, 'Add from Google Drive'));
  state.job = { kind: 'save', current: 2, total: 12 };
  try {
    const html = render([file('a', 'a.pdf', 'application/pdf', 10)]);
    assert.ok(disabled(html, 'Save to Google Drive') && disabled(html, 'Save folder to Google Drive') && disabled(html, 'Add from Google Drive'));
    assert.match(html, /Saving 2 of 12 to Google Drive…/);
    assert.match(html, />Cancel</);
    state.job = { kind: 'add', current: 1, total: 3 };
    assert.match(render([]), /Adding 1 of 3 from Google Drive…/);
    state.job = { kind: 'add', current: 0, total: 0 };
    assert.match(render([]), /Adding from Google Drive…/);
  } finally { state.job = null; }
});

test('saving a folder on mobile data asks once with the total size', () => {
  const html = renderToStaticMarkup(createElement(DownloadConfirmDialog, { presentation: 'sheet', request: { direction: 'up', name: null, size: 41943040 },
    onCancel() {}, onConfirm() {} }));
  assert.match(html, /Upload on mobile data\?/);
  assert.match(html, /These files are 40\.0 MB in total\. File transfers are set to Wi‑Fi only\./);
  assert.match(html, />Upload</);
});

test('a search lists results with their details whichever view is chosen, and keeps the Grid/List switch on that choice', () => {
  state.files = [file('a', 'Sorting.pdf', 'application/pdf', 10)];
  const page = () => renderToStaticMarkup(createElement(FileList, { moduleId: 'm', presentation: 'sheet', viewChoice: true }));
  const chosen = (html: string) => html.match(/<[^>]*role="tab"[^>]*>/g)?.find(tag => tag.includes('aria-selected="true"'))?.match(/aria-label="([^"]*)"/)?.[1];
  // Shown once for screen readers, and again on screen in a list only.
  const timesDetailed = (html: string) => html.replace(/<[^>]*>/g, '').split('Added 1 Dec 2026').length - 1;
  const given = Object.getOwnPropertyDescriptor(globalThis, 'history');
  const search = (query: string) => Object.defineProperty(globalThis, 'history', { configurable: true, value: { state: { notesFilter: { query, kinds: [] } } } });
  try {
    for (const [mode, label, whenBrowsing] of [['grid', 'Grid', 1], ['list', 'List', 2]] as const) {
      setNotesFileView(mode);
      search('sorting');
      assert.equal(chosen(page()), label);
      assert.equal(timesDetailed(page()), 2);
      search('');
      assert.equal(chosen(page()), label);
      assert.equal(timesDetailed(page()), whenBrowsing);
    }
  } finally {
    setNotesFileView('list');
    if (given) Object.defineProperty(globalThis, 'history', given);
    else Reflect.deleteProperty(globalThis, 'history');
    state.files = [];
  }
});

test('a search left in this history entry comes back, and covers the folders inside with where each result is', () => {
  const inner = file('a', 'Sorting.pdf', 'application/pdf', 10);
  state.files = [{ ...inner, attachment: { ...inner.attachment, folderId: 'w3' } }];
  state.folders = [folderRecord('w3', 'm', 'Week 3')];
  state.notes = [listedNote('n', 'm', 'Sorting notes', 'w3'), listedNote('o', 'm', 'Trees')];
  const page = () => renderToStaticMarkup(createElement(FileList, { moduleId: 'm', presentation: 'sheet', viewChoice: true }));
  const given = Object.getOwnPropertyDescriptor(globalThis, 'history');
  try {
    assert.doesNotMatch(page(), /Sorting\.pdf/);
    Object.defineProperty(globalThis, 'history', { configurable: true, value: { state: { notesFilter: { query: 'sorting', kinds: [] } } } });
    const html = page();
    assert.match(html, /value="sorting"/);
    assert.match(html, /<mark>Sorting<\/mark> notes/);
    assert.match(html, /<mark>Sorting<\/mark>\.pdf/);
    assert.match(html, /In Week 3/);
    assert.doesNotMatch(html, /Trees/);
    Object.defineProperty(globalThis, 'history', { configurable: true, value: { state: { notesFilter: { query: 5 } } } });
    assert.match(page(), /Trees/);
  } finally {
    if (given) Object.defineProperty(globalThis, 'history', given);
    else Reflect.deleteProperty(globalThis, 'history');
    Object.assign(state, { files: [], folders: [], notes: [] });
  }
});
