import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemRef } from '../../src/shared/features/notes/folderContents';
import { createItemMover, moveProblem, PlaceRefusedError } from '../../src/shared/features/notes/moveItems';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { RecordDeletedError } from '../../src/shared/sync/liveRecords';
import { FolderDeletedError } from '../../src/shared/sync/placement';
import { element, noteUpdate } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

const folder = (id: string): ItemRef => ({ type: 'folder', id });
const note = (id: string): ItemRef => ({ type: 'note', id });
const file = (id: string): ItemRef => ({ type: 'attachment', id });

async function setup() {
  const base = await setupNotes();
  const { folders, notes, files, pdf, db, name } = base;
  for (const [id, parentFolderId] of [['a', null], ['b', null], ['inner', 'a']] as const) await folders.create({ id, moduleId: 'm', parentFolderId, name: id });
  await notes.create({ id: 'n', moduleId: 'm', folderId: 'a', title: 'Note' });
  await files.add({ id: 'f', moduleId: 'm', filename: 'f.pdf', contents: pdf() });
  const mover = createItemMover(createManagedDatabase(async () => db), name);
  // Each live item with the folder or module it is listed in.
  const where = async () => Object.fromEntries([
    ...(await folders.list()).map(record => [record.id, record.parentFolderId ?? record.moduleId]),
    ...(await notes.list()).map(item => [item.note.id, item.note.folderId ?? item.note.moduleId]),
    ...(await files.list()).files.map(item => [item.attachment.id, item.attachment.folderId ?? item.attachment.moduleId]),
  ]);
  return { ...base, mover, where };
}
const start = { a: 'm', b: 'm', inner: 'a', n: 'a', f: 'm' };

test('several items move together and Undo returns each to its own folder', async () => {
  const { mover, where } = await setup();
  const { undo } = await mover.move([folder('inner'), note('n'), file('f')], { moduleId: 'm', folderId: 'b' });
  assert.deepEqual(await where(), { a: 'm', b: 'm', inner: 'b', n: 'b', f: 'b' });
  await undo();
  assert.deepEqual(await where(), start);
});

test('notes and files move to another module, and a note takes its pasted images along', async () => {
  const { mover, where, files, text, store } = await setup();
  await files.add({ id: 'pasted', moduleId: 'm', folderId: 'a', embedded: true, filename: 'x.png', contents: new Blob(['x'], { type: 'image/png' }) });
  await text.append('n', noteUpdate(element('image', [], { src: 'attachment:pasted' })), 1);
  await mover.move([note('n'), file('f')], { moduleId: 'other' });
  assert.deepEqual(await where(), { ...start, n: 'other', f: 'other' });
  assert.equal((await store.read('attachment', 'pasted'))!.view.record.moduleId, 'other');
});

test('if one item can’t be saved, none move', async () => {
  const { mover, where } = await setup();
  await assert.rejects(mover.move([note('n'), file('missing')], { moduleId: 'm', folderId: 'b' }));
  assert.deepEqual(await where(), start);
});

test('a mixed selection with a folder can’t go to another module', async () => {
  const { mover, where, folders } = await setup();
  assert.match(moveProblem([file('f'), folder('a')], { moduleId: 'other' }, await folders.placement())!, /another module/);
  await assert.rejects(mover.move([file('f'), folder('a')], { moduleId: 'other' }), PlaceRefusedError);
  assert.deepEqual(await where(), start);
});

test('a folder can’t go into itself or its subfolder', async () => {
  const { mover, folders, where } = await setup();
  for (const folderId of ['a', 'inner']) {
    assert.match(moveProblem([folder('a')], { moduleId: 'm', folderId }, await folders.placement())!, /inside itself/);
    await assert.rejects(mover.move([folder('a')], { moduleId: 'm', folderId }), PlaceRefusedError);
  }
  assert.deepEqual(await where(), start);
});

test('moving to where the items already are changes nothing', async () => {
  const { mover, where, store } = await setup();
  const waiting = async () => (await store.pending()).map(item => item.token).sort();
  const before = await waiting();
  await mover.move([note('n'), folder('inner')], { moduleId: 'm', folderId: 'a' });
  assert.deepEqual(await where(), start);
  assert.deepEqual(await waiting(), before);
});

test('an item deleted in another tab stops the move', async () => {
  const { mover, where, files, folders } = await setup();
  await files.remove('f');
  await assert.rejects(mover.move([folder('inner'), file('f')], { moduleId: 'm', folderId: 'b' }), RecordDeletedError);
  await folders.remove('a');
  await assert.rejects(mover.move([note('n')], { moduleId: 'm', folderId: 'b' }), RecordDeletedError);
  assert.deepEqual(await where(), { b: 'm' });
});

test('deleting several items offers one Restore that brings all back', async () => {
  const { mover, where } = await setup();
  const { undo } = await mover.remove([folder('a'), file('f')]);
  assert.deepEqual(await where(), { b: 'm' });
  await undo();
  assert.deepEqual(await where(), start);
});

test('Restore leaves alone an item that was already deleted before', async () => {
  const { mover, where, files } = await setup();
  await files.remove('f');
  await (await mover.remove([note('n'), file('f')])).undo();
  assert.deepEqual(await where(), { a: 'm', b: 'm', inner: 'a', n: 'a' });
});

test('Restore moves an item out of a folder deleted meanwhile', async () => {
  const { mover, where, folders } = await setup();
  const { undo } = await mover.remove([note('n')]);
  await folders.remove('a');
  await undo();
  assert.deepEqual(await where(), { b: 'm', n: 'm', f: 'm' });
});

test('Undo doesn’t return an item to a folder deleted meanwhile', async () => {
  const { mover, where, folders } = await setup();
  const { undo } = await mover.move([note('n'), file('f')], { moduleId: 'm', folderId: 'b' });
  await folders.remove('a');
  await assert.rejects(undo(), FolderDeletedError);
  assert.deepEqual(await where(), { b: 'm', n: 'b', f: 'b' });
});
