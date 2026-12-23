import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { createContentCache } from '../../src/shared/features/files/transfers/contentCache';
import type { ItemRef } from '../../src/shared/features/notes/folderContents';
import { createItemClipboard } from '../../src/shared/features/notes/itemClipboard';
import { createItemMover, PlaceRefusedError } from '../../src/shared/features/notes/moveItems';
import { readUpdate } from '../../src/shared/sync/notes/noteText';
import { element, noteUpdate, paragraphUpdate, textOf } from '../helpers/noteDocs';
import { setupNotes } from '../helpers/notesSetup';

const ref = (type: ItemRef['type'], id: string): ItemRef => ({ type, id });

async function setup() {
  const base = await setupNotes();
  const { folders, notes, files, text, pdf, db, name } = base;
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await folders.create({ id: 'inner', moduleId: 'm', parentFolderId: 'week', name: 'Inner' });
  await notes.create({ id: 'n', moduleId: 'm', folderId: 'inner', title: 'Note' });
  await text.append('n', paragraphUpdate('hello'), 1);
  await files.add({ id: 'f', moduleId: 'm', folderId: 'week', filename: 'f.pdf', contents: pdf() });
  const mover = createItemMover(createManagedDatabase(async () => db), name);
  const noteNamed = async (title: string, except = 'n') => (await notes.list()).find(item => item.note.title === title && item.note.id !== except)!.note;
  const fileNamed = async (filename: string, except = 'f') => (await files.list()).files.find(item => item.attachment.filename === filename && item.attachment.id !== except)!.attachment;
  return { ...base, mover, noteNamed, fileNamed };
}

test('a copied note has the same text, and editing either leaves the other alone', async () => {
  const { mover, noteNamed, text } = await setup();
  await mover.copy([ref('note', 'n')], { moduleId: 'other' });
  const copy = await noteNamed('Note');
  assert.equal(copy.moduleId, 'other');
  assert.equal(textOf((await text.load(copy.id)).update), 'hello');
  await text.append(copy.id, paragraphUpdate('only in the copy'), 1);
  await text.append('n', paragraphUpdate('only in the original'), 1);
  assert.doesNotMatch(textOf((await text.load('n')).update), /copy/);
  assert.doesNotMatch(textOf((await text.load(copy.id)).update), /original/);
});

test('a copied note keeps its images when the original’s are gone', async () => {
  const { mover, noteNamed, text, files, store } = await setup();
  await files.add({ id: 'pasted', moduleId: 'm', folderId: 'inner', embedded: true, filename: 'x.png', contents: new Blob(['x'], { type: 'image/png' }) });
  await text.append('n', noteUpdate(element('image', [], { src: 'attachment:pasted' })), 1);
  await mover.copy([ref('note', 'n')], { moduleId: null });
  const [imageId] = readUpdate((await text.load((await noteNamed('Note')).id)).update).imageIds;
  assert.notEqual(imageId, 'pasted');
  await files.remove('pasted');
  const image = (await store.read('attachment', imageId))!.view;
  assert.deepEqual([image.deleted, image.record.embedded, image.record.moduleId], [false, true, null]);
  assert.equal((await files.contents(imageId)).status, 'ok');
});

test('a copied note is linked to the same files, once each', async () => {
  const { mover, noteNamed, links, files, pdf } = await setup();
  await files.add({ id: 'gone', moduleId: 'm', filename: 'gone.pdf', contents: pdf() });
  await links.link({ type: 'note', id: 'n' }, 'f');
  await links.link({ type: 'note', id: 'n' }, 'gone');
  await files.remove('gone');
  await mover.copy([ref('note', 'n')], { moduleId: 'other' });
  const copy = { type: 'note', id: (await noteNamed('Note')).id } as const;
  assert.deepEqual(await links.filesOf(copy), ['f']);
  await links.unlink(copy, 'f');
  assert.deepEqual(await links.sourcesOf('f'), [{ type: 'note', id: 'n' }]);
});

test('a copied file names the contents already stored, so it opens without another upload', async () => {
  const { mover, files, fileNamed, contents } = await setup();
  await mover.copy([ref('attachment', 'f')], { moduleId: 'other' });
  const copy = await fileNamed('f.pdf');
  assert.equal((await contents.list()).length, 1);
  assert.equal((await files.contents(copy.id)).status, 'ok');
});

test('deleting the original and clearing downloaded files keeps a copy that isn’t in Drive yet', async () => {
  const { mover, files, fileNamed, contents, db } = await setup();
  await db.execute("INSERT INTO connected_google_account VALUES (1, 'account-a', 'a@example.com')");
  await mover.copy([ref('attachment', 'f')], { moduleId: 'other' });
  await files.remove('f');
  await createContentCache({ database: db, contents }).clear();
  await files.sweep();
  assert.equal((await files.contents((await fileNamed('f.pdf')).id)).status, 'ok');
});

test('a copied folder brings its subfolders, notes and files, but not deleted ones, also to another module', async () => {
  const { mover, folders, notes, files, pdf } = await setup();
  await notes.create({ id: 'gone', moduleId: 'm', folderId: 'week', title: 'Gone' });
  await notes.remove('gone');
  await folders.create({ id: 'goneFolder', moduleId: 'm', parentFolderId: 'week', name: 'Gone folder' });
  await files.add({ id: 'goneToo', moduleId: 'm', folderId: 'goneFolder', filename: 'gone.pdf', contents: pdf() });
  await folders.remove('goneFolder');
  await mover.copy([ref('folder', 'week')], { moduleId: 'other' });
  const copied = (await folders.list()).filter(folder => folder.moduleId === 'other');
  assert.deepEqual(copied.map(folder => folder.name).sort(), ['Inner', 'Week 3']);
  const inner = copied.find(folder => folder.name === 'Inner')!;
  assert.equal(inner.parentFolderId, copied.find(folder => folder.name === 'Week 3')!.id);
  assert.deepEqual((await notes.list()).filter(item => item.note.moduleId === 'other').map(item => [item.note.title, item.note.folderId]), [['Note', inner.id]]);
  assert.deepEqual((await files.list()).files.filter(file => file.attachment.moduleId === 'other').map(file => file.attachment.filename), ['f.pdf']);
});

test('a copy in the same folder is called Copy of', async () => {
  const { mover, folders, notes, fileNamed, noteNamed } = await setup();
  await mover.copy([ref('attachment', 'f')], { moduleId: 'm', folderId: 'week' });
  assert.equal((await fileNamed('Copy of f.pdf')).folderId, 'week');
  await mover.copy([ref('folder', 'week')], { moduleId: 'm' });
  assert.ok((await folders.list()).some(folder => folder.name === 'Copy of Week 3'));
  await notes.create({ id: 'blank', moduleId: null, folderId: null, title: '' });
  await mover.copy([ref('note', 'blank')], { moduleId: null });
  assert.ok(await noteNamed('Copy of Untitled'));
});

test('a folder can’t be copied into itself, and if one item can’t be copied, none are', async () => {
  const { mover, files, folders } = await setup();
  await assert.rejects(mover.copy([ref('attachment', 'f'), ref('folder', 'week')], { moduleId: 'm', folderId: 'inner' }), PlaceRefusedError);
  await assert.rejects(mover.copy([ref('attachment', 'f'), ref('note', 'missing')], { moduleId: 'other' }));
  assert.equal((await files.list()).files.length, 1);
  assert.equal((await folders.list()).length, 2);
});

test('undoing a copy moves the copies to the bin and leaves the originals', async () => {
  const { mover, folders, files } = await setup();
  await (await mover.copy([ref('folder', 'week')], { moduleId: 'other' })).undo();
  assert.equal((await folders.list()).length, 2);
  assert.deepEqual((await files.list()).files.map(file => file.attachment.id), ['f']);
});

test('the clipboard holds the last cut or copied items until cleared', () => {
  const clipboard = createItemClipboard();
  let changes = 0;
  const stop = clipboard.subscribe(() => { changes++; });
  clipboard.set('cut', [ref('note', 'n')]);
  clipboard.set('copy', [ref('attachment', 'f')]);
  assert.deepEqual(clipboard.get(), { mode: 'copy', items: [ref('attachment', 'f')] });
  clipboard.clear();
  assert.equal(clipboard.get(), null);
  assert.equal(changes, 3);
  stop();
});
