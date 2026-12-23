import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleDeletionMessage } from '../../src/shared/features/timetable/timetableDraft';
import { availableOfflineFiles } from '../../src/shared/features/files/transfers/contentCache';
import { ModuleDeletedError, readLiveRecords } from '../../src/shared/sync/liveRecords';
import { FolderDeletedError } from '../../src/shared/sync/placement';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  await base.folders.create({ id: 'top', moduleId: 'm', parentFolderId: null, name: 'Lectures' });
  await base.folders.create({ id: 'sub', moduleId: 'm', parentFolderId: 'top', name: 'Week 1' });
  const note = (id: string, folderId: string | null) => base.store.save({ requestId: id, type: 'note', id, command: { kind: 'create',
    record: { schemaVersion: 1, id, appDataId: base.scope.appDataId, moduleId: 'm', folderId, title: id } } });
  const listed = async () => (await base.files.list()).files.map(file => file.attachment.id).sort();
  const liveNotes = async () => (await readLiveRecords(base.db, base.scope)).filter(item => item.type === 'note').map(item => item.record.id);
  return { ...base, note, listed, liveNotes };
}

test('deleting a folder hides its notes and files, and Restore brings them back', async () => {
  const { folders, files, note, listed, liveNotes, pdf } = await setup();
  await note('n', 'sub');
  await files.add({ id: 'f', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() });
  await folders.remove('top');
  assert.deepEqual([await listed(), await liveNotes(), await folders.list()], [[], [], []]);
  await folders.restore('top');
  assert.deepEqual([await listed(), await liveNotes(), (await folders.list()).map(item => item.id)], [['f'], ['n'], ['sub', 'top']]);
});

test('a note deleted before its folder stays deleted after the folder is restored', async () => {
  const { folders, store, note, liveNotes } = await setup();
  await note('n', 'top');
  const { bytes } = (await store.read('note', 'n'))!;
  await store.save({ requestId: 'delete', type: 'note', id: 'n', command: { kind: 'change', context: bytes, edit: { kind: 'delete' } } });
  await folders.remove('top');
  await folders.restore('top');
  assert.deepEqual(await liveNotes(), []);
});

test('a folder restored on its own leaves the deleted folder above it, and stays put while its module is deleted', async () => {
  const { folders, academic, module } = await setup();
  await folders.remove('sub');
  await folders.remove('top');
  await folders.restore('sub');
  assert.deepEqual((await folders.list()).map(item => [item.id, item.parentFolderId]), [['sub', null]]);
  await academic.deleteModule(module);
  await assert.rejects(folders.restore('top'), ModuleDeletedError);
});

test('restoring a file from a deleted folder moves it to the module’s top level', async () => {
  const { folders, files, pdf } = await setup();
  await files.add({ id: 'f', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() });
  await folders.remove('top');
  await files.restore('f');
  const [{ attachment }] = (await files.list()).files;
  assert.deepEqual([attachment.moduleId, attachment.folderId], ['m', null]);
});

test('restoring it from a deleted module moves it to General', async () => {
  const { academic, module, files, pdf } = await setup();
  await files.add({ id: 'f', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() });
  await academic.deleteModule(module);
  await files.restore('f');
  const [{ attachment }] = (await files.list()).files;
  assert.deepEqual([attachment.moduleId, attachment.folderId], [null, null]);
});

test('saving into a deleted folder is refused', async () => {
  const { folders, files, pdf } = await setup();
  await files.add({ id: 'kept', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() });
  await folders.remove('top');
  await assert.rejects(files.add({ id: 'f', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() }), FolderDeletedError);
  await assert.rejects(files.rename('kept', 'b.pdf', 'rename'), FolderDeletedError);
  await assert.rejects(folders.create({ id: 'new', moduleId: 'm', parentFolderId: 'sub', name: 'x' }), FolderDeletedError);
});

test('a folder moves within its module, but never into itself or another module', async () => {
  const { folders } = await setup();
  await folders.create({ id: 'far', moduleId: 'other', parentFolderId: null, name: 'Far' });
  await assert.rejects(folders.move('top', 'sub'), /inside itself/);
  await assert.rejects(folders.move('sub', 'far'), /stays in its module/);
  await folders.move('sub', null);
  await folders.move('top', 'sub');
  await folders.rename('top', ' Labs ');
  assert.deepEqual((await folders.list()).filter(item => item.moduleId === 'm').map(item => [item.name, item.parentFolderId]), [['Week 1', null], ['Labs', 'sub']]);
});

test('a file in a deleted folder still opens from a task that links it', async () => {
  const { folders, files, links, tasks, pdf } = await setup();
  await tasks.save({ id: 't', title: 'Read', moduleId: 'm', category: 'assignment', status: 'pending', deadline: null });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'top', filename: 'a.pdf', contents: pdf() });
  await links.link({ type: 'task', id: 't' }, 'f');
  await folders.remove('top');
  const linked = await links.filesOf({ type: 'task', id: 't' });
  assert.deepEqual((await files.listByIds(linked)).files.map(file => file.attachment.id), ['f']);
  assert.equal((await files.contents('f')).status, 'ok');
});

test('a file in a deleted folder can’t be linked', async () => {
  const { folders, files, links, tasks, pdf } = await setup();
  await tasks.save({ id: 't', title: 'Read', moduleId: 'm', category: 'assignment', status: 'pending', deadline: null });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'top', filename: 'a.pdf', contents: pdf() });
  await folders.remove('top');
  await assert.rejects(links.link({ type: 'task', id: 't' }, 'f'));
});

test('pasted images are left out of file lists but still found by ID', async () => {
  const { files, listed } = await setup();
  await files.add({ id: 'image', moduleId: 'm', embedded: true, filename: 'a.png', contents: new Blob(['x'], { type: 'image/png' }) });
  assert.deepEqual(await listed(), []);
  assert.deepEqual((await files.listByIds(['image'])).files.map(file => file.attachment.id), ['image']);
});

test('making a folder available offline covers its subfolders', async () => {
  const { db, scope, files, pdf } = await setup();
  await files.add({ id: 'deep', moduleId: 'm', folderId: 'sub', filename: 'a.pdf', contents: pdf() });
  await files.add({ id: 'beside', moduleId: 'm', filename: 'b.pdf', contents: pdf() });
  await files.setAvailableOffline({ kind: 'note-folder', id: 'top' }, true);
  const { files: listed, offlineNoteFolders } = await files.list();
  assert.deepEqual(Object.fromEntries(listed.map(file => [file.attachment.id, file.availableOffline])), { deep: 'folder', beside: null });
  assert.deepEqual(offlineNoteFolders, ['top']);
  assert.deepEqual((await availableOfflineFiles(db, scope)).map(file => file.id), ['deep']);
});

test('the module deletion message counts notes but not pasted images', async () => {
  const { academic, files, note } = await setup();
  await note('n', 'sub');
  await files.add({ id: 'image', moduleId: 'm', embedded: true, filename: 'a.png', contents: new Blob(['x'], { type: 'image/png' }) });
  assert.equal(moduleDeletionMessage(await academic.moduleContents('m')), '1 note will move to the bin with it.');
});
