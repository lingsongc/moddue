import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import type { FolderRecord } from '../../src/shared/features/notes/domain/note';
import { folderRecord, notesLibrary } from '../helpers/notesLibrary';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';

const base = { schemaVersion: 1 as const, appDataId: 'data' };
const module = (id: string, code: string): ModuleRecord => ({ ...base, id, handbookId: 'hb', code, name: 'Algorithms', colour: 'sky' });
const attached = (id: string, moduleId: string | null) => ({ attachment: { ...base, id, moduleId, filename: `${id}.pdf`, mimeType: 'application/pdf', byteSize: 10, createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false }, onDevice: false, links: 0, availableOffline: null, transfer: { kind: 'none' }, createdAt: 1 });
const presses = new Map<string, () => void>();
const state = { timetable: null as object | null, files: [attached('a', null), attached('b', 'cs'), attached('c', 'cs')],
  folderMode: 'list' as 'grid' | 'list', fileMode: 'list' as 'grid' | 'list', timetableStatus: 'loaded',
  folders: [] as FolderRecord[], deletedFolders: [] as string[] };
Object.assign(globalThis, { notesPage: { presses, state } });
Object.assign(globalThis, { notesPageQuery: () => notesLibrary({ files: state.files as unknown as ListedFile[], folders: state.folders,
  deleted: state.deletedFolders, modules: [module('cs', 'CS2040S')] }) });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/devicePreferences.ts')) return mock(`export function useNotesFolderView() { return globalThis.notesPage.state.folderMode; }
    export function setNotesFolderView(mode) { globalThis.notesPage.state.folderMode = mode; }
    export function useNotesFileView() { return globalThis.notesPage.state.fileMode; }
    export function setNotesFileView(mode) { globalThis.notesPage.state.fileMode = mode; }`);
  if (url.endsWith('/FileItem.tsx')) return mock(`import { createElement } from 'react';
    import { GridListItem, Text } from 'react-aria-components';
    export function FileItem(props) { globalThis.notesPage.presses.set(props.name, props.onOpen);
      return createElement(GridListItem, { id: props.id, textValue: props.name, onAction: props.onOpen },
        props.name, createElement(Text, { slot: 'description' }, props.description)); }`);
  if (url.endsWith('/Button.tsx')) return mock('export function Button(props) { globalThis.notesPage.presses.set(props.children, props.onPress); return null; }');
  if (url.endsWith('/localQueries.ts') || url.endsWith('/localQueries.tsx')) return mock('export function useLocalQuery([key]) { return { query: { status: "loaded", value: globalThis.notesPageQuery(key) }, retry() {} }; }');
  if (url.endsWith('/noteStore.ts')) return mock('export const folderRepository = {}, noteRepository = {}, itemMover = {}; export const onNoteTextChange = () => () => {};');
  if (url.endsWith('/useSavedTimetable.ts')) return mock('export function useSavedTimetable() { return { status: globalThis.notesPage.state.timetableStatus, saved: globalThis.notesPage.state.timetable }; }');
  if (url.endsWith('/driveCopyStore.ts')) return mock('export const driveJob = { progress: () => null, busy: () => false, subscribe: () => () => {} }; export const driveActions = {};');
  if (url.endsWith('/useDriveActions.tsx')) return mock('export function useDriveActions() { return { dialog: null }; }');
  if (url.endsWith('/accountConnectionStore.ts')) return mock('export const accountConnection = {};');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = {}; export const transferProgress = { get: () => null, waitingForWifi: () => false, noSpace: () => false, badDownload: () => false, subscribe: () => () => {} };');
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export function imageAddress() {} export async function openFile() {}');
  if (url.endsWith('/LinkToDialog.tsx')) return mock('export function LinkToDialog() { return null; }');
  if (url.endsWith('/saveFileCopy.ts')) return mock('export const saveCopyLabel = "Download"; export async function saveFileCopy() {}');
  return nextLoad(url, context);
} });
Object.assign(globalThis, { React: await import('react') });
const { NotesView } = await import('../../src/shared/features/files/components/NotesView');
const { NotesFolderView } = await import('../../src/shared/features/files/components/NotesFolderView');
hook.deregister();

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const timetable = (modules: ModuleRecord[]) => ({ handbook: { educationLevel: 'university' }, modules: modules.map(record => ({ record })), slots: [] });
beforeEach(() => { presses.clear(); state.timetable = timetable([module('cs', 'CS2040S')]); state.folderMode = 'list'; state.timetableStatus = 'loaded';
  state.folders = []; state.deletedFolders = []; });

test('Notes lists module folders above unassigned files, and opens the chosen module', () => {
  const opened: (string | null)[] = [];
  const html = text(renderToStaticMarkup(createElement(NotesView, { presentation: 'dialog', onOpenFolder: id => opened.push(id) })));
  assert.match(html, /CS2040S Algorithms.*2 items.*a.pdf/);
  assert.doesNotMatch(html, /General, 1 file|b.pdf|c.pdf/);
  presses.get('CS2040S Algorithms')!();
  assert.deepEqual(opened, ['cs']);
});

test('Notes without a Handbook shows unassigned files directly', () => {
  state.timetable = null;
  const html = text(renderToStaticMarkup(createElement(NotesView, { presentation: 'sheet', onOpenFolder() {} })));
  assert.match(html, /a.pdf/);
  assert.doesNotMatch(html, /CS2040S/);
});

test('a long list that is already loaded shows every item at once, so Back can return to any of them', () => {
  const { files } = state;
  state.files = Array.from({ length: 300 }, (_, index) => attached(`long-${index}`, null));
  try {
    const html = renderToStaticMarkup(createElement(NotesView, { presentation: 'dialog', onOpenFolder() {} }));
    assert.equal(new Set(html.match(/long-\d+\.pdf/g)).size, 300);
  } finally { state.files = files; }
});

test('a folder names its module, and a deleted module says so', () => {
  const folder = (moduleId: string | undefined) => renderToStaticMarkup(createElement(NotesFolderView,
    { moduleId, presentation: 'dialog', onOpenNotes() {} }));
  assert.match(folder('cs'), /<h1[^>]*>CS2040S<\/h1>.*Algorithms.*aria-label="Notes and files"/);
  assert.match(folder(undefined), /<h1[^>]*>General<\/h1>.*aria-label="Notes and files"/);
  assert.match(folder('cs'), /aria-label="File view"/);
  assert.match(text(folder('gone')), /This (module|class) was deleted\./);
});

test('a folder inside a module shows its path and what is in it', () => {
  state.folders = [folderRecord('week3', 'cs', 'Week 3'), folderRecord('slides', 'cs', 'Slides', 'week3')];
  const html = text(renderToStaticMarkup(createElement(NotesFolderView, { moduleId: undefined, folderId: 'slides', presentation: 'dialog', onOpenNotes() {} })));
  assert.match(html, /Notes CS2040S Week 3 Slides/);
  const outer = renderToStaticMarkup(createElement(NotesFolderView, { moduleId: undefined, folderId: 'week3', presentation: 'dialog', onOpenNotes() {} }));
  assert.match(outer, /<h1[^>]*>Week 3<\/h1>/);
  assert.ok(presses.has('Slides'));
});

test('a deleted folder offers Restore, and one that isn’t here says so', () => {
  const folder = (folderId: string) => text(renderToStaticMarkup(createElement(NotesFolderView, { moduleId: undefined, folderId, presentation: 'dialog', onOpenNotes() {} })));
  state.folders = [folderRecord('week3', 'cs', 'Week 3'), folderRecord('slides', 'cs', 'Slides', 'week3')];
  state.deletedFolders = ['week3'];
  for (const id of ['week3', 'slides']) {
    presses.clear();
    assert.match(folder(id), /This folder was deleted\./);
    assert.ok(presses.has('Restore'));
  }
  assert.match(folder('unknown'), /This folder isn’t on this device\./);
});

test('one Notes view switch controls the overview with kind filters and no separate Files heading', () => {
  for (const mode of ['grid', 'list'] as const) {
    state.folderMode = mode;
    const html = renderToStaticMarkup(createElement(NotesView, { presentation: 'dialog', onOpenFolder() {} }));
    assert.match(html, /role="tablist"[^>]*aria-label="Notes view"|aria-label="Notes view"[^>]*role="tablist"/);
    assert.equal((html.match(/role="tablist"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /aria-label="File type"|<h2[^>]*>Files<\/h2>/);
    assert.match(html, /aria-label="Kind"/);
    assert.match(html, /aria-label="Grid"/);
    assert.match(html, /aria-label="List"/);
    assert.equal((html.match(/aria-label="Folders"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /aria-label="General, 1 file"|General, 1 file/);
    assert.match(html, /a.pdf/);
    assert.match(text(html) + html, /CS2040S Algorithms.*2 items/);
    assert.ok(html.indexOf('Notes view') < html.indexOf('aria-label="Folders"'));
    const selected = html.match(/<[^>]*role="tab"[^>]*>/g)?.find(tag => tag.includes('aria-selected="true"')) ?? '';
    assert.match(selected, new RegExp(`aria-label="${mode === 'grid' ? 'Grid' : 'List'}"`));
  }
});

test('Grid retains a title-only module’s full accessible name and follows Handbook changes', () => {
  state.folderMode = 'grid';
  state.timetable = timetable([{ ...module('art', 'unused'), code: null, name: 'A very long course title with no code' }]);
  const render = () => renderToStaticMarkup(createElement(NotesView, { presentation: 'dialog', onOpenFolder() {} }));
  assert.match(render(), /<div[^>]*role="row"[^>]*aria-label="A very long course title with no code"/);
  state.timetable = null;
  assert.doesNotMatch(render(), /A very long course title/);
  assert.match(render(), /a.pdf/);
});

test('module loading or failure leaves unassigned files reachable', () => {
  for (const status of ['loading', 'failed']) {
    state.timetableStatus = status;
    const html = renderToStaticMarkup(createElement(NotesView, { presentation: 'dialog', onOpenFolder() {} }));
    assert.match(html, /a.pdf/);
    assert.doesNotMatch(html, /aria-label="Folder view"/);
  }
});
