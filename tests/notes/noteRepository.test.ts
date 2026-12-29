import assert from 'node:assert/strict';
import { test } from 'node:test';
import { element, noteUpdate, textOf } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  await base.folders.create({ id: 'folder', moduleId: 'm', parentFolderId: null, name: 'Lectures' });
  await base.notes.create({ id: 'n', moduleId: 'm', folderId: 'folder', title: 'Week 1' });
  await base.files.add({ id: 'picture', moduleId: 'm', folderId: 'folder', embedded: true, filename: 'a.png', contents: new Blob(['x'], { type: 'image/png' }) });
  await base.text.append('n', noteUpdate(element('paragraph', ['Hello']), element('image', [], { src: 'attachment:picture' })), 1);
  const imagePlace = async () => {
    const { moduleId, folderId } = (await base.files.listByIds(['picture'])).files[0].attachment;
    return { moduleId, folderId };
  };
  return { ...base, imagePlace };
}

test('a new note is listed in its folder, by when its text last changed', async () => {
  const { notes } = await setup();
  const before = Date.now();
  await notes.create({ id: 'empty', moduleId: null, folderId: null, title: '' });
  const listed = Object.fromEntries((await notes.list()).map(item => [item.note.id, item]));
  assert.deepEqual([listed.n.note.folderId, listed.n.note.title, listed.empty.note.moduleId], ['folder', 'Week 1', null]);
  for (const { editedAt } of Object.values(listed)) assert.ok(Math.abs(editedAt - before) < 60_000);
});

test('moving a note keeps its text and takes its pasted images with it', async () => {
  const { notes, text, imagePlace } = await setup();
  const place = { moduleId: 'other', folderId: null };
  await notes.move('n', place);
  assert.equal(textOf((await text.load('n')).update), 'Hello');
  assert.deepEqual(await imagePlace(), place);
  assert.equal((await notes.load('n'))?.note.moduleId, 'other');
});

test('a note can’t move into a deleted folder', async () => {
  const { notes, folders } = await setup();
  await notes.move('n', { moduleId: 'm', folderId: null });
  await folders.remove('folder');
  await assert.rejects(notes.move('n', { moduleId: 'm', folderId: 'folder' }));
});

test('a note can’t be created in a folder or module this device doesn’t have', async () => {
  const { notes } = await setup();
  await assert.rejects(notes.create({ id: 'stray', moduleId: 'm', folderId: 'missing', title: 'Stray' }));
  await assert.rejects(notes.create({ id: 'stray', moduleId: 'missing', folderId: null, title: 'Stray' }));
  assert.equal(await notes.load('stray'), null);
});

test('a deleted note leaves the list and Restore brings it back with its text', async () => {
  const { notes, text } = await setup();
  await notes.remove('n');
  assert.deepEqual(await notes.list(), []);
  assert.equal((await notes.load('n'))?.deleted, true);
  await notes.restore('n');
  assert.deepEqual((await notes.list()).map(item => item.note.folderId), ['folder']);
  assert.equal(textOf((await text.load('n')).update), 'Hello');
});

test('a note restored from a deleted module brings its images to General', async () => {
  const { notes, academic, module, imagePlace } = await setup();
  await academic.deleteModule(module);
  assert.equal((await notes.load('n'))?.deleted, true);
  await notes.restore('n');
  assert.deepEqual(await imagePlace(), { moduleId: null, folderId: null });
});

test('a title change is a save that sync hears, and an unchanged title saves nothing', async () => {
  const { notes } = await setup();
  let saves = 0;
  notes.subscribeSaves(() => { saves++; });
  await notes.rename('n', 'Week 1');
  assert.equal(saves, 0);
  await notes.rename('n', 'Week 2');
  assert.equal(saves, 1);
  assert.equal((await notes.load('n'))?.note.title, 'Week 2');
});
