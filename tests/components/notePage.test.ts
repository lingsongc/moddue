import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { OpenNote } from '../../src/shared/features/notes/useNotes';
import { folderRecord, listedNote } from '../helpers/notesLibrary';

const state = { note: null as OpenNote | null, editorDeleted: null as boolean | null };
Object.assign(globalThis, { notePage: state });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (/\/localQueries\.tsx?$/.test(url)) return mock('export function useLocalQuery() { return { query: { status: "loaded", value: globalThis.notePage.note }, retry() {} }; }');
  if (url.endsWith('/noteStore.ts')) return mock('export const folderRepository = {}, noteRepository = {}, itemMover = {}, noteTextStore = {}; export function announceNoteText() {} export function onNoteTextChange() {}');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = {};');
  if (url.endsWith('/useSavedTimetable.ts')) return mock('export function useSavedTimetable() { return { status: "loaded", saved: { modules: [{ record: { id: "cs", code: "CS2040S", name: null } }] } }; }');
  if (url.endsWith('/NoteEditor.tsx')) return mock('export function NoteEditor({ isDeleted }) { globalThis.notePage.editorDeleted = isDeleted; return null; }');
  return nextLoad(url, context);
} });
const { NotePage } = await import('../../src/shared/features/notes/components/NotePage');
const { linkAddress } = await import('../../src/shared/features/notes/components/LinkDialog');
hook.deregister();

Object.assign(globalThis, { history: { state: null } });
const { note } = listedNote('n', 'cs', 'Graphs', 'w3');
const render = () => renderToStaticMarkup(createElement(NotePage, { noteId: 'n', presentation: 'dialog' }));
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
beforeEach(() => { state.note = { note, deleted: false, folder: { ...folderRecord('w3', 'cs', 'Week 3'), deleted: false } }; });

test('a note shows its title to edit, a heading and the way back to its folder', () => {
  const html = render();
  assert.match(html, /<h1[^>]*>Graphs<\/h1>/);
  assert.match(html, /<input[^>]*aria-label="Title"[^>]*value="Graphs"/);
  assert.match(text(html), /Week 3/);
  state.note = { note: { ...note, folderId: null }, deleted: false, folder: null };
  assert.match(text(render()), /CS2040S/);
  state.note = { note: { ...note, moduleId: null, folderId: null, title: '' }, deleted: false, folder: null };
  assert.match(text(render()), /Untitled.*Notes/);
});

test('a note opened from a search leads back to its results', () => {
  try {
    Object.assign(globalThis, { history: { state: { fromSearch: 'graph' } } });
    assert.match(text(render()), /Search results/);
  } finally { Object.assign(globalThis, { history: { state: null } }); }
  assert.doesNotMatch(text(render()), /Search results/);
});

test('a note can be edited as text or as Markdown', () => {
  const html = render();
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*aria-label="Editor"|aria-label="Editor"[^>]*aria-selected="true"/);
  assert.match(html, /aria-label="Markdown"/);
  state.note!.deleted = true;
  assert.doesNotMatch(render(), /aria-label="Markdown"/);
});

test('a deleted note offers Restore and its title and text can’t be edited', () => {
  state.note!.deleted = true;
  const html = render();
  assert.match(text(html), /This note was deleted\..*Restore/);
  assert.match(html, /<input[^>]*readOnly=""/i);
  assert.equal(state.editorDeleted, true);
  assert.doesNotMatch(html, /Note actions/);
});

test('a note that isn’t on this device says so', () => {
  state.note = null;
  assert.match(text(render()), /This note isn’t on this device\./);
});

test('a link address is completed when its start is left out, and only web and email addresses are allowed', () => {
  assert.equal(linkAddress('example.com/a'), 'https://example.com/a');
  assert.equal(linkAddress('localhost:3000'), 'https://localhost:3000');
  assert.equal(linkAddress('http://example.com'), 'http://example.com');
  assert.equal(linkAddress('tutor@example.com'), 'mailto:tutor@example.com');
  for (const address of ['javascript:alert(1)', 'data:text/html,x', 'file:///c:/x', 'two words']) assert.equal(linkAddress(address), null, address);
});
