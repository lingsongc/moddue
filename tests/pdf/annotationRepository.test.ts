import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { notifyChange, subscribeToChanges } from '../../src/shared/data/changeNotifications';
import { createAnnotationRepository } from '../../src/shared/features/pdf/data-access/annotationRepository';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { encodeStrokes, maxDrawingPoints } from '../../src/shared/features/pdf/domain/strokes';
import { RecordDeletedError } from '../../src/shared/sync/liveRecords';
import { createRecordDocument, saveRecordDocument } from '../../src/shared/sync/recordDocument';
import { samples } from '../helpers/annotations';
import { setupNotes } from '../helpers/notesSetup';

async function setup() {
  const base = await setupNotes();
  const { db, name, files, folders, scope, pdf } = base;
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'week', filename: 'f.pdf', contents: pdf('f') });
  await files.add({ id: 'g', moduleId: null, filename: 'g.pdf', contents: pdf('g') });
  const annotations = createAnnotationRepository(name, { openDatabase: async () => db });
  const own = (record: AnnotationRecord): AnnotationRecord => ({ ...record, appDataId: scope.appDataId });
  const create = (record: AnnotationRecord) => ({ kind: 'create', record: own(record) }) as const;
  const ids = async (attachmentId = 'f') => (await annotations.list(attachmentId)).map(record => record.id).sort();
  const text = async (id: string) => (await annotations.list('f')).find(record => record.id === id)?.text;
  return { ...base, annotations, own, create, ids, text };
}

function heard(t: TestContext, subscribe: (listener: () => void) => () => void): () => number {
  let count = 0;
  t.after(subscribe(() => { count += 1; }));
  return () => count;
}

test('one action saves every change in it, and lists only that PDF’s annotations', async () => {
  const { annotations, own, create, ids } = await setup();
  await annotations.save('f', [create(samples.comment), create(samples.highlight)], 'one');
  await annotations.save('g', [create({ ...samples.pen, attachmentId: 'g' })], 'two');
  assert.deepEqual(await ids('g'), ['pen']);
  await annotations.save('f', [{ kind: 'patch', id: 'comment', fields: { text: 'Changed', color: '#112233' } }, { kind: 'delete', id: 'highlight' }], 'three');
  assert.deepEqual(await annotations.list('f'), [{ ...own(samples.comment), text: 'Changed', color: '#112233' }]);
  await annotations.save('f', [{ kind: 'restore', id: 'highlight' }], 'four');
  assert.deepEqual(await ids(), ['comment', 'highlight']);
});

test('nothing is saved to a PDF that is missing, deleted or in a deleted folder or module', async () => {
  const { annotations, create, files, folders, academic, module, ids } = await setup();
  const refused = (id: string, attachmentId = 'f') => assert.rejects(annotations.save(attachmentId, [create({ ...samples.comment, attachmentId })], id), RecordDeletedError);
  await refused('missing', 'nowhere');
  await files.remove('f');
  await refused('file');
  await files.restore('f');
  await folders.remove('week');
  await refused('folder');
  await folders.restore('week');
  await academic.deleteModule(module);
  await refused('module');
  await academic.restoreModule('m');
  assert.deepEqual(await ids(), []);
});

test('an open PDF hears that it was deleted with its folder, and that it was restored', async t => {
  const { annotations, files, folders } = await setup();
  const own = heard(t, call => annotations.subscribe('f', call));
  assert.equal(await annotations.isPdfDeleted('f'), false);
  await folders.remove('week');
  assert.deepEqual([own() > 0, await annotations.isPdfDeleted('f')], [true, true]);
  const before = own();
  await files.restore('f');
  assert.deepEqual([own() > before, await annotations.isPdfDeleted('f')], [true, false]);
});

test('an annotation can’t be saved or changed through another PDF', async () => {
  const { annotations, create, text } = await setup();
  await annotations.save('f', [create(samples.comment)], 'create');
  await assert.rejects(annotations.save('g', [create(samples.highlight)], 'wrong create'));
  await assert.rejects(annotations.save('g', [{ kind: 'patch', id: 'comment', fields: { text: 'Changed' } }], 'wrong patch'));
  assert.equal(await text('comment'), 'Check this');
});

test('repeating a request ID saves nothing twice, even long after', async () => {
  const { annotations, create, text, ids } = await setup();
  const edit = (value: string) => [{ kind: 'patch', id: 'comment', fields: { text: value } }] as const;
  await annotations.save('f', [create(samples.comment)], 'create');
  await annotations.save('f', [create(samples.comment)], 'create');
  await annotations.save('f', edit('first'), 'first');
  await annotations.save('f', edit('second'), 'second');
  await annotations.save('f', edit('first'), 'first');
  assert.equal(await text('comment'), 'second');
  await annotations.save('f', [{ kind: 'delete', id: 'comment' }], 'delete');
  await annotations.save('f', [{ kind: 'delete', id: 'comment' }], 'delete');
  await annotations.save('f', [{ kind: 'restore', id: 'comment' }], 'restore');
  await annotations.save('f', [{ kind: 'delete', id: 'comment' }], 'delete');
  assert.deepEqual(await ids(), ['comment']);
  await assert.rejects(annotations.save('f', edit('third'), 'first'), /reused/);
});

test('a failed save keeps none of its changes and tells nobody', async t => {
  const { annotations, create, ids } = await setup();
  const listener = heard(t, call => annotations.subscribe('f', call)), timer = heard(t, call => annotations.subscribeSaves(call));
  await assert.rejects(annotations.save('f', [create(samples.comment), { kind: 'patch', id: 'missing', fields: { text: 'x' } }], 'one'));
  await assert.rejects(annotations.save('f', [create(samples.comment), create({ ...samples.pen, strokes: 'not strokes' })], 'two'));
  assert.deepEqual([await ids(), listener(), timer()], [[], 0, 0]);
});

test('an annotation deleted elsewhere stays deleted, and the rest of the action is saved', async () => {
  const { annotations, create, ids, text } = await setup();
  await annotations.save('f', [create(samples.comment), create(samples.pen)], 'create');
  await annotations.save('f', [{ kind: 'delete', id: 'pen' }], 'elsewhere');
  await annotations.save('f', [{ kind: 'patch', id: 'pen', fields: { color: '#000000' } }, { kind: 'delete', id: 'pen' },
    { kind: 'restore', id: 'comment' }, { kind: 'patch', id: 'comment', fields: { text: 'Kept' } }], 'action');
  assert.deepEqual([await ids(), await text('comment')], [['comment'], 'Kept']);
});

test('a save is heard by its own PDF’s listeners and the sync timer, and doesn’t reload the main queries', async t => {
  const { annotations, create, name } = await setup();
  const own = heard(t, call => annotations.subscribe('f', call)), other = heard(t, call => annotations.subscribe('g', call));
  const timer = heard(t, call => annotations.subscribeSaves(call)), main = heard(t, call => subscribeToChanges(name, call));
  await annotations.save('f', [create(samples.comment)], 'one');
  await annotations.save('f', [], 'empty');
  assert.deepEqual([own(), other(), timer(), main()], [1, 0, 1, 0]);
});

test('another tab hears a save, and only for its own PDF', async t => {
  type Channel = { name: string; onmessage: ((event: { data: unknown }) => void) | null };
  const open: Channel[] = [], sent: { name: string; data: unknown }[] = [];
  class TabChannel implements Channel {
    onmessage: Channel['onmessage'] = null;
    constructor(readonly name: string) { open.push(this); }
    postMessage(data: unknown) { sent.push({ name: this.name, data }); }
    close() { open.splice(open.indexOf(this), 1); }
  }
  for (const [key, value] of [['window', {}], ['BroadcastChannel', TabChannel]] as const) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : Reflect.deleteProperty(globalThis, key));
  }
  const { annotations, create } = await setup();
  sent.length = 0;
  await annotations.save('f', [create(samples.comment)], 'one');
  const messages = sent.splice(0);
  // This page now stands for the other tab, and receives what the save sent.
  const own = heard(t, call => annotations.subscribe('f', call)), other = heard(t, call => annotations.subscribe('g', call));
  for (const { name, data } of messages) open.filter(channel => channel.name === name).forEach(channel => channel.onmessage?.({ data }));
  assert.deepEqual([own(), other()], [1, 0]);
});

test('an annotation received by sync reaches an open viewer', async t => {
  const { annotations, own, db, store, scope, name, ids } = await setup();
  const listener = heard(t, call => annotations.subscribe('f', call));
  await db.transaction(tx => store.receive(tx, 'annotation', 'comment', saveRecordDocument('annotation', createRecordDocument('annotation', own(samples.comment))), scope));
  notifyChange(name, 'sync');
  assert.deepEqual([listener(), await ids()], [1, ['comment']]);
});

test('moving the largest drawing many times leaves little behind on the device', async () => {
  const { annotations, create, db } = await setup();
  const strokes = encodeStrokes([Array.from({ length: maxDrawingPoints }, (_, i) => [300 + Math.sin(i * 12.9) * 250, 400 + Math.cos(i * 7.7) * 300] as const)]);
  await annotations.save('f', [create({ ...samples.pen, strokes })], 'create');
  for (let i = 0; i < 100; i++) await annotations.save('f', [{ kind: 'patch', id: 'pen', fields: { strokeEdits: `0,${i * 100},${-i * 100},#112233,200` } }], `move ${i}`);
  const [row] = await db.query(`SELECT SUM(LENGTH(intent) + LENGTH(result)) AS size FROM sync_record_receipts WHERE entity_type='annotation'`);
  assert.ok(Number(row.size) < strokes.length, `receipts take ${row.size}`);
});

test('a listed file says whether it has annotations now', async () => {
  const { annotations, create, files } = await setup();
  const annotated = async () => Object.fromEntries((await files.listByIds(['f', 'g'])).files.map(file => [file.attachment.id, file.annotated]));
  assert.deepEqual(await annotated(), { f: false, g: false });
  await annotations.save('f', [create(samples.comment)], 'one');
  assert.deepEqual(await annotated(), { f: true, g: false });
  await annotations.save('f', [{ kind: 'delete', id: 'comment' }], 'two');
  assert.deepEqual(await annotated(), { f: false, g: false });
});
