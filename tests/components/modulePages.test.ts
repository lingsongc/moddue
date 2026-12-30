import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';
import { notesLibrary } from '../helpers/notesLibrary';
import type { TaskRecord } from '../../src/shared/features/tasks/domain/task';

const base = { schemaVersion: 1 as const, appDataId: 'data' };
const module: ModuleRecord = { ...base, id: 'cs', handbookId: 'hb', code: 'CS2040S', name: 'Algorithms', colour: 'sky' };
const task = (id: string, moduleId: string | null, status: TaskRecord['status']) =>
  ({ createdAt: 1, record: { ...base, id, title: id, moduleId, category: 'quiz', status, deadline: null } });
const tasks = [task('Pay fees', null, 'pending'), task('Email tutor', null, 'done'), task('Problem set', 'cs', 'done')];

const presses = new Map<string, () => void>();
const page = { presses, entries: { tasks, events: [], modules: [module] }, timetable: null as object | null };
Object.assign(globalThis, { modulePages: page });
Object.assign(globalThis, { modulePagesQuery: () => notesLibrary({ modules: [module] }) });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.endsWith('/LinkedFiles.tsx')) return { format: 'module', shortCircuit: true, source: 'export function LinkedFiles() { return null; }' };
  if (url.endsWith('/Button.tsx')) return mock('export function Button(props) { globalThis.modulePages.presses.set(props["aria-label"] ?? props.children, props.onPress); return null; }');
  if (url.endsWith('/useTaskList.ts')) return mock(`export function useTaskList() { return { query: { status: "loaded", value: globalThis.modulePages.entries }, retry() {} }; }
    export function useTaskDetails() {} export function useEntryDetails() {} export function useEventDetails() {}`);
  if (url.endsWith('/localQueries.ts') || url.endsWith('/localQueries.tsx')) return mock('export function useLocalQuery([key]) { return { query: { status: "loaded", value: globalThis.modulePagesQuery(key) }, retry() {} }; }');
  if (url.endsWith('/noteStore.ts')) return mock('export const folderRepository = {}, noteRepository = {}, itemMover = {}; export const onNoteTextChange = () => () => {};');
  if (url.endsWith('/driveCopyStore.ts')) return mock('export const driveJob = { progress: () => null, busy: () => false, subscribe: () => () => {} }; export const driveActions = {};');
  if (url.endsWith('/accountConnectionStore.ts')) return mock('export const accountConnection = {};');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = {}; export const transferProgress = { get: () => null, waitingForWifi: () => false, noSpace: () => false, badDownload: () => false, subscribe: () => () => {} };');
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = {}; export function imageAddress() {} export async function openFile() {}');
  if (url.endsWith('/LinkToDialog.tsx')) return mock('export function LinkToDialog() { return null; }');
  if (url.endsWith('/saveFileCopy.ts')) return mock('export const saveCopyLabel = "Download"; export const saveOriginalLabel = "Download original"; export const downloadEntries = () => [{ id: "download", label: "Download" }]; export async function saveFileCopy() {}');
  if (url.endsWith('/useSavedTimetable.ts')) return mock('export function useSavedTimetable() { return { status: "loaded", saved: globalThis.modulePages.timetable }; }');
  return nextLoad(url, context);
} });
const { ModulesView } = await import('../../src/shared/features/modules/components/ModulesView');
const { ModuleView } = await import('../../src/shared/features/modules/components/ModuleView');
const { GeneralView } = await import('../../src/shared/features/modules/components/GeneralView');
hook.deregister();

const timetable = (modules: ModuleRecord[]) => ({ handbook: { educationLevel: 'university' }, modules: modules.map(record => ({ record })), slots: [] });
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const opens = (html: string) => [...html.matchAll(/aria-label="Open ([^"]+)"/g)].map(([, title]) => title);
const modulesPage = () => text(renderToStaticMarkup(createElement(ModulesView, { onCreateHandbook() {}, onOpenModule() {}, onOpenGeneral() {} })));
const modulePage = (props: Partial<ComponentProps<typeof ModuleView>> = {}) => renderToStaticMarkup(createElement(ModuleView,
  { moduleId: 'cs', presentation: 'dialog', onAddEntry() {}, onEditClasses() {}, onOpenModules() {}, ...props }));

beforeEach(() => { presses.clear(); page.timetable = timetable([module]); });

test('General leads the Modules page with its unfinished count, whether or not modules are set up', () => {
  assert.match(modulesPage(), /General .*1 to do .*CS2040S/);
  for (const saved of [timetable([]), null]) {
    page.timetable = saved;
    const html = modulesPage();
    assert.match(html, /General .*1 to do/);
    assert.doesNotMatch(html, /CS2040S/);
  }
});

test('a module’s page lists only its own tasks, finished ones included, and adds into that module', () => {
  const added: string[] = [];
  assert.deepEqual(opens(modulePage({ onAddEntry: moduleId => added.push(moduleId) })), ['Problem set']);
  presses.get('Add task or event here')!();
  assert.deepEqual(added, ['cs']);
});

test('General’s page lists only tasks without a module and has no classes', () => {
  const html = renderToStaticMarkup(createElement(GeneralView, { presentation: 'dialog', onAdd() {} }));
  assert.deepEqual(opens(html).sort(), ['Email tutor', 'Pay fees']);
  assert.doesNotMatch(text(html), /Classes/);
});

test('module and General pages have a Notes and files section', () => {
  for (const html of [modulePage(), renderToStaticMarkup(createElement(GeneralView, { presentation: 'dialog', onAdd() {} }))]) {
    assert.match(html, /<section[^>]*aria-label="Notes and files"[^>]*>.*<h2>Notes and files<\/h2>/);
  }
});
