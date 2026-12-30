import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ModuleRecord } from '../../src/shared/features/academic/domain/academicRecords';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { groupItemActions, itemMenu, selectionMenu, type ItemMenuContext, type ItemMenuOption } from '../../src/shared/features/notes/itemMenus';
import type { ListedItem } from '../../src/shared/features/notes/folderContents';
import { offlineState } from '../../src/shared/features/notes/useNotes';
import { folderRecord, listedNote, notesLibrary } from '../helpers/notesLibrary';

const hook = registerHooks({ load: (url, context, nextLoad) => url.endsWith('.css')
  ? { format: 'module', shortCircuit: true, source: 'export default {}' } : nextLoad(url, context) });
const { SelectionBar } = await import('../../src/shared/features/notes/components/SelectionBar');
const { moveChoices } = await import('../../src/shared/features/notes/components/MoveToDialog');
hook.deregister();

const attachment = { attachment: { id: 'a', filename: 'a.pdf' }, transfer: { kind: 'none' } } as unknown as ListedFile;
const folder: ListedItem = { type: 'folder', folder: folderRecord('w3', 'cs', 'Week 3') };
const note: ListedItem = { type: 'note', note: listedNote('n', 'cs', 'Summary') };
const file: ListedItem = { type: 'attachment', file: attachment };
const context: ItemMenuContext = { linked: true, copying: false, offlineOf: () => null };
const labels = (entries: readonly ItemMenuOption[]) => entries.flatMap(entry => [entry.label, ...'children' in entry ? entry.children.map(child => child.label) : []]);

test('the bar says how many are selected and offers its actions by name', () => {
  const html = renderToStaticMarkup(createElement(SelectionBar, { count: 3, actions: selectionMenu([folder, note, file], context), onAction() {}, onClear() {} }));
  assert.match(html, /3 selected/);
  for (const name of ['Move to…', 'Cut', 'Copy', 'Delete', 'Clear']) assert.match(html, new RegExp(`aria-label="${name}"`));
});

test('Download and Save to Google Drive are offered only when every selected item is a file', () => {
  assert.ok(labels(selectionMenu([file, file], context)).includes('Download'));
  assert.ok(labels(selectionMenu([file], context)).includes('Save to Google Drive'));
  assert.ok(!labels(selectionMenu([file], { ...context, linked: false })).includes('Save to Google Drive'));
  for (const items of [[file, note], [file, folder]]) assert.doesNotMatch(labels(selectionMenu(items, context)).join(), /Download|Google Drive/);
});

test('Download original is offered only for a file with annotations', () => {
  const annotated: ListedItem = { type: 'attachment', file: { ...attachment, annotated: true } };
  assert.ok(labels(itemMenu(annotated, context)).includes('Download original'));
  assert.ok(!labels(itemMenu(file, context)).includes('Download original'));
});

test('offline access is offered for folders and files, but not notes or what a folder above keeps', () => {
  assert.ok(labels(selectionMenu([folder, file], context)).includes('Make available offline'));
  assert.ok(labels(selectionMenu([folder, file], { ...context, offlineOf: () => 'own' })).includes('Remove offline access'));
  assert.doesNotMatch(labels(selectionMenu([folder, note], context)).join(), /offline/);
  assert.doesNotMatch(labels(selectionMenu([folder, file], { ...context, offlineOf: () => 'above' })).join(), /offline/);
});

test('every item can be opened, moved, cut, copied, renamed and deleted from its menu', () => {
  for (const item of [folder, note, file]) {
    const offered = labels(itemMenu(item, context));
    for (const label of ['Open', 'Move to…', 'Cut', 'Copy', 'Rename', 'Delete']) assert.ok(offered.includes(label), `${item.type}: ${label}`);
  }
});

test('item dropdowns group organisation actions and end with a separated Delete', () => {
  for (const item of [folder, note, file]) {
    const menu = itemMenu(item, context);
    const organise = menu.find(entry => entry.id === 'organise');
    assert.ok(organise && 'children' in organise);
    assert.deepEqual(organise.children.map(entry => entry.id), item.type === 'attachment' ? ['move', 'cut', 'copy', 'link'] : ['move', 'cut', 'copy']);
    assert.ok(menu.every(entry => !['move', 'cut', 'copy', 'link'].includes(entry.id)));
    assert.deepEqual(menu.at(-1), { id: 'delete', label: 'Delete', isDestructive: true, separatorBefore: true });
  }
});

test('the multi-item context menu groups actions while the selection toolbar keeps its direct actions', () => {
  const direct = selectionMenu([folder, note], context);
  assert.deepEqual(direct.slice(0, 3).map(entry => entry.id), ['move', 'cut', 'copy']);
  const menu = groupItemActions(direct);
  const organise = menu.find(entry => entry.id === 'organise');
  assert.ok(organise && 'children' in organise);
  assert.deepEqual(organise.children.map(entry => entry.id), ['move', 'cut', 'copy']);
  assert.equal(menu.at(-1)?.id, 'delete');
});

const module = (id: string, code: string): ModuleRecord => ({ schemaVersion: 1, appDataId: 'data', id, handbookId: 'hb', code, name: null, colour: 'sky' }) as unknown as ModuleRecord;
const library = notesLibrary({ modules: [module('cs', 'CS2040S'), module('ma', 'MA1521')],
  folders: [folderRecord('w3', 'cs', 'Week 3'), folderRecord('slides', 'cs', 'Slides', 'w3'), folderRecord('w4', 'cs', 'Week 4')] });
const paths = (choices: { path: string }[]) => choices.map(choice => choice.path);
const here = (choices: { path: string; isHere: boolean }[]) => paths(choices.filter(choice => choice.isHere));

test('Move to lists every place a note can go, and marks where it is', () => {
  const choices = moveChoices([{ type: 'note', id: 'n' }], { moduleId: 'cs', folderId: 'w3' }, library);
  assert.deepEqual(here(choices), ['CS2040S, Week 3']);
  assert.deepEqual(paths(choices),
    ['General', 'CS2040S', 'CS2040S, Week 3', 'CS2040S, Week 3, Slides', 'CS2040S, Week 4', 'MA1521']);
});

test('Move to leaves out other modules, the folder itself and folders inside it for a folder', () => {
  assert.deepEqual(paths(moveChoices([{ type: 'folder', id: 'w3' }, { type: 'note', id: 'n' }], { moduleId: 'cs' }, library)), ['CS2040S', 'CS2040S, Week 4']);
});

test('a folder inside one kept offline is kept with it', () => {
  const kept = { ...library, offlineFolders: ['w3'] };
  assert.equal(offlineState({ moduleId: 'cs', folderId: 'w3' }, kept), 'own');
  assert.equal(offlineState({ moduleId: 'cs', folderId: 'slides' }, kept), 'above');
  assert.equal(offlineState({ moduleId: 'cs', folderId: 'w4' }, kept), null);
  assert.equal(offlineState({ moduleId: 'cs', folderId: 'w4' }, { ...library, offlineModules: ['cs'] }), 'above');
});
