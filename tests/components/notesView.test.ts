import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';

const base = { schemaVersion: 1 as const, appDataId: 'data' };
const module = (id: string, code: string): ModuleRecord => ({ ...base, id, handbookId: 'hb', code, name: 'Algorithms', colour: 'sky' });
const attached = (id: string, moduleId: string | null) => ({ attachment: { ...base, id, moduleId, filename: `${id}.pdf` }, version: null, onDevice: false, createdAt: 1 });
const presses = new Map<string, () => void>();
const state = { timetable: null as object | null, files: [attached('a', null), attached('b', 'cs'), attached('c', 'cs')],
  folderMode: 'list' as 'grid' | 'list', fileMode: 'list' as 'grid' | 'list' };
Object.assign(globalThis, { notesPage: { presses, state } });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/devicePreferences.ts')) return mock(`export function useNotesFolderView() { return globalThis.notesPage.state.folderMode; }
    export function setNotesFolderView(mode) { globalThis.notesPage.state.folderMode = mode; }
    export function useNotesFileView() { return globalThis.notesPage.state.fileMode; }
    export function setNotesFileView(mode) { globalThis.notesPage.state.fileMode = mode; }`);
  if (url.endsWith('/ListRow.tsx')) return mock(`export function ListRow(props) { globalThis.notesPage.presses.set(props.label, props.onPress);
    return globalThis.React.createElement('button', null, props.label + ', ' + props.value); }`);
  if (url.endsWith('/Button.tsx')) return mock('export function Button(props) { globalThis.notesPage.presses.set(props.children, props.onPress); return null; }');
  if (url.endsWith('/useFiles.ts')) return mock(`export function useAllFiles() { return { query: { status: "loaded", value: globalThis.notesPage.state.files }, retry() {} }; }
    export function useFiles() { return { query: { status: "loaded", value: { files: [], availableOffline: false, connected: true } }, retry() {} }; }`);
  if (url.endsWith('/useSavedTimetable.ts')) return mock('export function useSavedTimetable() { return { status: "loaded", saved: globalThis.notesPage.state.timetable }; }');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = {}; export const transferProgress = { get: () => null, waitingForWifi: () => false, noSpace: () => false, badDownload: () => false, subscribe: () => () => {} };');
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export async function openFile() {}');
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
beforeEach(() => { presses.clear(); state.timetable = timetable([module('cs', 'CS2040S')]); state.folderMode = 'list'; });

test('Notes lists General, then each module with its file count, and opens the chosen folder', () => {
  const opened: (string | null)[] = [];
  const html = text(renderToStaticMarkup(createElement(NotesView, { onOpenFolder: id => opened.push(id) })));
  assert.match(html, /General, 1 file .*CS2040S Algorithms, 2 files/);
  presses.get('CS2040S Algorithms')!();
  presses.get('General')!();
  assert.deepEqual(opened, ['cs', null]);
});

test('Notes without a Handbook lists only General', () => {
  state.timetable = null;
  const html = text(renderToStaticMarkup(createElement(NotesView, { onOpenFolder() {} })));
  assert.match(html, /General, 1 file/);
  assert.doesNotMatch(html, /CS2040S/);
});

test('a folder names its module, and a deleted module says so', () => {
  const folder = (moduleId: string | undefined) => renderToStaticMarkup(createElement(NotesFolderView,
    { moduleId, presentation: 'dialog', onOpenNotes() {} }));
  assert.match(folder('cs'), /<h1[^>]*>CS2040S<\/h1>.*aria-label="Files"/);
  assert.match(folder(undefined), /<h1[^>]*>General<\/h1>.*aria-label="Files"/);
  assert.match(folder('cs'), /aria-label="File view"/);
  assert.match(text(folder('gone')), /This (module|class) was deleted\./);
});

test('both folder views expose one collection and named Grid and List tabs', () => {
  for (const mode of ['grid', 'list'] as const) {
    state.folderMode = mode;
    const html = renderToStaticMarkup(createElement(NotesView, { onOpenFolder() {} }));
    assert.match(html, /role="tablist"[^>]*aria-label="Folder view"|aria-label="Folder view"[^>]*role="tablist"/);
    assert.match(html, /aria-label="Grid"/);
    assert.match(html, /aria-label="List"/);
    assert.equal((html.match(/aria-label="Folders"/g) ?? []).length, 1);
    assert.match(html, /aria-label="General, 1 file"|General, 1 file/);
    assert.match(html, /CS2040S Algorithms, 2 files/);
  }
});

test('Grid retains a title-only module’s full accessible name and follows Handbook changes', () => {
  state.folderMode = 'grid';
  state.timetable = timetable([{ ...module('art', 'unused'), code: null, name: 'A very long course title with no code' }]);
  const render = () => renderToStaticMarkup(createElement(NotesView, { onOpenFolder() {} }));
  assert.match(render(), /aria-label="A very long course title with no code, 0 files"/);
  state.timetable = null;
  assert.doesNotMatch(render(), /A very long course title/);
  assert.match(render(), /aria-label="General, 1 file"/);
});
