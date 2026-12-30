import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { createItemMover } from '../../src/shared/features/notes/moveItems';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { readLiveRecords } from '../../src/shared/sync/liveRecords';
import type { RecordEdit } from '../../src/shared/sync/recordDocument';
import { samples } from '../helpers/annotations';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  const { db, scope, store, folders, files, pdf, name } = base;
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'week', filename: 'f.pdf', contents: pdf() });
  const annotate = (record: AnnotationRecord) => store.save({ requestId: `create:${record.id}`, type: 'annotation', id: record.id,
    command: { kind: 'create', record: { ...record, appDataId: scope.appDataId } } });
  const edit = async (id: string, change: RecordEdit) => store.save({ requestId: crypto.randomUUID(), type: 'annotation', id,
    command: { kind: 'change', context: (await store.read('annotation', id))!.bytes, edit: change } });
  await annotate(samples.comment);
  await annotate(samples.pen);
  const live = async () => (await readLiveRecords(db, scope)).flatMap(({ type, record }) => type === 'annotation' ? [record.id] : []);
  const mover = createItemMover(createManagedDatabase(async () => db), name);
  const copyOf = async () => (await files.list()).files.find(file => file.attachment.id !== 'f')!.attachment.id;
  return { ...base, annotate, edit, live, mover, copyOf };
}

test('one PDF’s annotations are read without the others’', async () => {
  const { store, annotate } = await setup();
  await annotate({ ...samples.highlight, attachmentId: 'another' });
  assert.deepEqual((await store.list('annotation', 'f')).map(item => item.record.id), ['comment', 'pen']);
});

test('deleting a PDF hides its annotations, and restoring it brings back all but those deleted before', async () => {
  const { files, edit, live, store } = await setup();
  await edit('pen', { kind: 'delete' });
  await files.remove('f');
  assert.deepEqual(await live(), []);
  assert.equal((await store.read('annotation', 'comment'))!.view.deleted, false);
  await files.restore('f');
  assert.deepEqual(await live(), ['comment']);
});

test('deleting the folder or module above a PDF does the same', async () => {
  const { folders, academic, module, edit, live } = await setup();
  await edit('pen', { kind: 'delete' });
  await folders.remove('week');
  assert.deepEqual(await live(), []);
  await folders.restore('week');
  assert.deepEqual(await live(), ['comment']);
  await academic.deleteModule(module);
  assert.deepEqual(await live(), []);
  await academic.restoreModule('m');
  assert.deepEqual(await live(), ['comment']);
});

test('an annotation that arrives before its PDF is kept', async () => {
  const { annotate, live } = await setup();
  await annotate({ ...samples.highlight, attachmentId: 'not-here-yet' });
  assert.deepEqual(await live(), ['comment', 'highlight', 'pen']);
});

test('a copied PDF has its own annotations, without the deleted ones, and changing them leaves the original alone', async () => {
  const { mover, edit, store, copyOf } = await setup();
  await edit('pen', { kind: 'delete' });
  await mover.copy([{ type: 'attachment', id: 'f' }], { moduleId: 'other' });
  const [copy, ...rest] = await store.list('annotation', await copyOf());
  assert.equal(rest.length, 0);
  assert.notEqual(copy.record.id, 'comment');
  const { id: _, attachmentId: __, ...copied } = copy.record;
  const { id: ___, attachmentId: ____, ...original } = (await store.read('annotation', 'comment'))!.view.record;
  assert.deepEqual(copied, original);
  await edit(copy.record.id, { kind: 'patch', fields: { text: 'only in the copy' } });
  assert.equal((await store.read('annotation', 'comment'))!.view.record.text, 'Check this');
});

test('copying the folder a PDF is in copies its annotations too', async () => {
  const { mover, store, copyOf } = await setup();
  await mover.copy([{ type: 'folder', id: 'week' }], { moduleId: 'other' });
  assert.deepEqual((await store.list('annotation', await copyOf())).map(item => item.record.kind).sort(), ['comment', 'pen']);
});
