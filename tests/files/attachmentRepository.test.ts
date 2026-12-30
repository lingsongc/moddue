import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import type { Database } from '../../src/shared/data/sqlite/sqlTypes';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createMemoryContentStore, StorageFullError, type AttachmentContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { ModuleDeletedError } from '../../src/shared/sync/liveRecords';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { createRecordDocumentStore } from '../../src/shared/sync/recordDocumentStore';
import { moduleDeletionMessage } from '../../src/shared/features/timetable/timetableDraft';
import { samples } from '../helpers/annotations';
import { createTestDriver } from '../helpers/sqliteDriver';

const pdf = (text = 'pdf bytes') => new Blob([text], { type: 'application/pdf' });

async function setup(contents: AttachmentContentStore = createMemoryContentStore(), wrap?: (db: Database) => Database) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const opened = wrap ? wrap(db) : db;
  const academic = createAcademicRepository('files', { openDatabase: async () => db });
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  const { module } = await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [], removedSlots: [] });
  const files = createAttachmentRepository(contents, 'files', { openDatabase: async () => opened });
  const store = async () => createRecordDocumentStore(db, await readLocalScope(db));
  const listed = async () => (await files.list()).files.map(file => [file.attachment.id, file.attachment.filename, file.onDevice]);
  return { db, academic, module, files, contents, store, listed, appDataId: handbook.appDataId };
}

test('a PDF added with annotations has them at once, and a failed one leaves neither behind', async () => {
  const { files, listed, store, appDataId } = await setup();
  const annotations = [samples.pen, samples.comment].map(record => ({ ...record, attachmentId: 'f1' }));
  const added = await files.add({ id: 'f1', moduleId: 'm', filename: 'Copy.pdf', contents: pdf(), annotations });
  assert.equal(added.annotated, true);
  assert.deepEqual((await (await store()).list('annotation', 'f1')).map(({ record }) => [record.kind, record.appDataId]).sort(), [['comment', appDataId], ['pen', appDataId]]);
  const broken = { ...samples.comment, id: 'broken', attachmentId: 'f2', color: 'red' };
  await assert.rejects(files.add({ id: 'f2', moduleId: 'm', filename: 'Broken.pdf', contents: pdf(), annotations: [{ ...samples.pen, id: 'pen-2', attachmentId: 'f2' }, broken] }));
  assert.deepEqual(await listed(), [['f1', 'Copy.pdf', true]]);
  assert.deepEqual(await (await store()).list('annotation', 'f2'), []);
});

test('an added PDF is listed on this device and opens with the same bytes', async () => {
  const { files } = await setup();
  const added = await files.add({ id: 'f1', moduleId: 'm', filename: 'Lecture 1.pdf', contents: pdf() });
  assert.equal(added.attachment.filename, 'Lecture 1.pdf');
  assert.equal(added.attachment.mimeType, 'application/pdf');
  assert.equal(added.attachment.byteSize, 9);
  assert.equal(added.onDevice, true);
  const opened = await files.contents('f1');
  assert.equal(opened.status, 'ok');
  assert.ok(opened.status === 'ok' && opened.source.kind === 'blob');
  assert.equal(opened.status === 'ok' && opened.source.kind === 'blob' && await opened.source.blob.text(), 'pdf bytes');
});

test('General files are listed beside module files', async () => {
  const { files, listed } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Fees.pdf', contents: pdf() });
  await files.add({ id: 'f2', moduleId: 'm', filename: 'Notes.pdf', contents: pdf() });
  assert.deepEqual((await listed()).map(([id]) => id).sort(), ['f1', 'f2']);
});

test('a refused file saves nothing and stores nothing', async () => {
  const { files, contents, listed } = await setup();
  await assert.rejects(files.add({ id: 'f1', moduleId: 'm', filename: 'notes.txt', contents: new Blob(['x'], { type: 'text/plain' }) }),
    { message: 'Moddue can add PDF, PNG, JPEG and WebP files.' });
  assert.deepEqual(await listed(), []);
  assert.deepEqual(await contents.list(), []);
});

test('a full device refuses the file and saves nothing', async () => {
  const { files, listed } = await setup(createMemoryContentStore({ capacity: 4 }));
  await assert.rejects(files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() }), StorageFullError);
  assert.deepEqual(await listed(), []);
});

test('adding to a deleted module fails and keeps no contents', async () => {
  const { files, academic, module, contents } = await setup();
  await academic.deleteModule(module);
  await assert.rejects(files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() }), ModuleDeletedError);
  assert.deepEqual(await contents.list(), []);
});

test('adding to a module this device’s data no longer has fails instead of hiding the file', async () => {
  const { files, contents, listed } = await setup();
  await assert.rejects(files.add({ id: 'f1', moduleId: 'from-replaced-data', filename: 'a.pdf', contents: pdf() }), ModuleDeletedError);
  assert.deepEqual([await listed(), await contents.list()], [[], []]);
});

test('a failed save whose records were committed keeps its contents', async () => {
  let failAfterCommit = false;
  const { files, contents } = await setup(createMemoryContentStore(), db => ({
    ...db,
    async transaction(work) {
      const result = await db.transaction(work);
      if (failAfterCommit) throw new Error('reply lost');
      return result;
    },
  }));
  failAfterCommit = true;
  await assert.rejects(files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() }), { message: 'reply lost' });
  assert.equal((await contents.list()).length, 1);
  failAfterCommit = false;
  assert.equal((await files.contents('f1')).status, 'ok');
});

test('renaming changes the listed name, and a blank name is refused', async () => {
  const { files, listed } = await setup();
  await files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() });
  await files.rename('f1', 'Week 1 slides.pdf', 'rename:1');
  assert.deepEqual(await listed(), [['f1', 'Week 1 slides.pdf', true]]);
  await assert.rejects(files.rename('f1', '  ', 'rename:2'), { message: 'Enter a file name.' });
});

test('a removed file can be restored, and a removed module takes its files with it', async () => {
  const { files, academic, module, listed } = await setup();
  await files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() });
  await files.remove('f1');
  assert.deepEqual(await listed(), []);
  await files.restore('f1');
  assert.equal((await listed()).length, 1);
  await academic.deleteModule(module);
  assert.deepEqual(await listed(), []);
  await academic.restoreModule('m');
  assert.equal((await listed()).length, 1);
});

test('deleting a module counts its files', async () => {
  const { files, academic } = await setup();
  await files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() });
  await files.add({ id: 'f2', moduleId: 'm', filename: 'b.pdf', contents: pdf() });
  assert.equal((await academic.moduleContents('m')).files, 2);
  assert.equal(moduleDeletionMessage({ classes: 0, tasks: 1, events: 0, files: 2 }), '1 task and 2 files will move to the bin with it.');
});

test('a file from another device whose contents have not arrived is listed as not on this device', async () => {
  const { files, store, appDataId } = await setup();
  await (await store()).save({ requestId: 'x', type: 'attachment', id: 'remote',
    command: { kind: 'create', record: { schemaVersion: 1, id: 'remote', appDataId, moduleId: 'm', filename: 'Remote.pdf',
      mimeType: 'application/pdf', byteSize: 4, sha256: 'a'.repeat(64), contentRef: 'not-here', createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false } } });
  const [listed] = (await files.list()).files;
  assert.equal(listed.onDevice, false);
  assert.equal((await files.contents('remote')).status, 'missing');
});

test('contents whose size differs from the record are reported as damaged', async () => {
  const { files, contents } = await setup();
  const added = await files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() });
  await contents.write(added.attachment.contentRef, new Blob(['short']));
  assert.equal((await files.contents('f1')).status, 'damaged');
});

test('cleanup removes old unnamed contents only, and a deleted file keeps its contents for Restore', async () => {
  let now = Date.now() - 2 * 60 * 60 * 1000;
  const contents = createMemoryContentStore({ now: () => now });
  const { files } = await setup(contents);
  await files.add({ id: 'f1', moduleId: 'm', filename: 'a.pdf', contents: pdf() });
  await contents.write('orphan-old', new Blob(['x']));
  now = Date.now();
  await contents.write('orphan-new', new Blob(['y']));
  await files.remove('f1');
  assert.equal(await files.sweep(), 1);
  assert.deepEqual((await contents.list()).map(item => item.contentRef).filter(ref => ref.startsWith('orphan')), ['orphan-new']);
  await files.restore('f1');
  assert.equal((await files.contents('f1')).status, 'ok');
});

test('a file the browser gives no type is added by its name, and an unknown name is still refused', async () => {
  const { files } = await setup();
  const added = await files.add({ id: 'f1', moduleId: 'm', filename: 'Scan.PDF', contents: new Blob(['pdf bytes']) });
  assert.equal(added.attachment.mimeType, 'application/pdf');
  const opened = await files.contents('f1');
  assert.equal(opened.status === 'ok' && opened.mimeType, 'application/pdf');
  await assert.rejects(files.add({ id: 'f2', moduleId: 'm', filename: 'notes', contents: new Blob(['x']) }),
    { message: 'Moddue can add PDF, PNG, JPEG and WebP files.' });
});

test('restoring a file that is not stored says the file is missing', async () => {
  const { files } = await setup();
  await assert.rejects(files.restore('nothing'), { message: 'File is missing' });
});

test('a save listener that fails doesn’t make a committed add look failed, and the others still hear it', async () => {
  const { files, listed } = await setup();
  let heard = 0;
  files.subscribeSaves(() => { throw new Error('listener broke'); });
  files.subscribeSaves(() => { heard++; });
  assert.equal((await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf() })).attachment.id, 'f1');
  await files.setAvailableOffline({ kind: 'file', id: 'f1' }, true);
  assert.equal(heard, 2);
  assert.deepEqual(await listed(), [['f1', 'Notes.pdf', true]]);
});
