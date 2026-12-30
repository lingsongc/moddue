import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createTestDriver } from '../helpers/sqliteDriver';

const pdf = (text = 'pdf bytes') => new Blob([text], { type: 'application/pdf' });

async function setup() {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  const academic = createAcademicRepository('offline', { openDatabase: async () => db });
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [], removedSlots: [] });
  const files = createAttachmentRepository(createMemoryContentStore(), 'offline', { openDatabase: async () => db });
  const marks = async () => Object.fromEntries((await files.list()).files.map(file => [file.attachment.id, file.availableOffline]));
  return { db, files, marks };
}

test('a file made available offline lists as such and stops being so when removed', async () => {
  const { files, marks } = await setup();
  await files.add({ id: 'a', moduleId: 'm', filename: 'A.pdf', contents: pdf() });
  await files.add({ id: 'b', moduleId: 'm', filename: 'B.pdf', contents: pdf() });
  await files.setAvailableOffline({ kind: 'file', id: 'a' }, true);
  assert.deepEqual(await marks(), { a: 'file', b: null });
  await files.setAvailableOffline({ kind: 'file', id: 'a' }, false);
  assert.deepEqual(await marks(), { a: null, b: null });
});

test('every file in an available-offline folder lists as available offline, General included, and the folder is listed', async () => {
  const { files, marks } = await setup();
  await files.add({ id: 'a', moduleId: 'm', filename: 'A.pdf', contents: pdf() });
  await files.add({ id: 'g', moduleId: null, filename: 'G.pdf', contents: pdf() });
  await files.setAvailableOffline({ kind: 'folder', moduleId: 'm' }, true);
  assert.deepEqual(await marks(), { a: 'folder', g: null });
  await files.setAvailableOffline({ kind: 'folder', moduleId: null }, true);
  assert.deepEqual(await marks(), { a: 'folder', g: 'folder' });
  assert.deepEqual([...(await files.list()).offlineFolders].sort(), [null, 'm'].sort());
  await files.add({ id: 'later', moduleId: 'm', filename: 'Later.pdf', contents: pdf() });
  assert.equal((await marks()).later, 'folder');
});

test('while its folder is available offline the folder decides, and the file’s own mark outlasts the folder’s', async () => {
  const { files, marks } = await setup();
  await files.add({ id: 'a', moduleId: 'm', filename: 'A.pdf', contents: pdf() });
  await files.setAvailableOffline({ kind: 'file', id: 'a' }, true);
  await files.setAvailableOffline({ kind: 'folder', moduleId: 'm' }, true);
  assert.deepEqual(await marks(), { a: 'folder' });
  await files.setAvailableOffline({ kind: 'folder', moduleId: 'm' }, false);
  assert.deepEqual(await marks(), { a: 'file' });
});

test('adding and opening a file record when it was last opened', async () => {
  const { db, files } = await setup();
  const added = await files.add({ id: 'a', moduleId: null, filename: 'A.pdf', contents: pdf() });
  const openedAt = async () => Number((await db.query('SELECT last_opened_at FROM attachment_contents WHERE content_ref = ?',
    [added.attachment.contentRef]))[0].last_opened_at);
  const afterAdd = await openedAt();
  assert.ok(afterAdd > 0);
  await db.execute('UPDATE attachment_contents SET last_opened_at = 1');
  await files.contents('a');
  assert.ok(await openedAt() >= afterAdd);
});

test('making something available offline asks for a sync', async () => {
  const { files } = await setup();
  await files.add({ id: 'a', moduleId: null, filename: 'A.pdf', contents: pdf() });
  let asked = 0;
  files.subscribeSaves(() => { asked++; });
  await files.setAvailableOffline({ kind: 'folder', moduleId: null }, true);
  assert.equal(asked, 1);
});

test('marks from an earlier generation of this dataset are removed when files are tidied, and other datasets keep theirs', async () => {
  const { db, files } = await setup();
  const [{ id, generation }] = await db.query('SELECT id, generation FROM app_data');
  await db.execute("INSERT INTO available_offline VALUES (?, ?, 'folder', '')", [id, Number(generation) - 1]);
  await db.execute("INSERT INTO available_offline VALUES ('other-dataset', 1, 'folder', '')");
  await files.setAvailableOffline({ kind: 'folder', moduleId: null }, true);
  await files.sweep();
  const rows = await db.query('SELECT app_data_id, generation FROM available_offline ORDER BY app_data_id, generation');
  assert.deepEqual(rows.map(row => [String(row.app_data_id), Number(row.generation)]),
    [[String(id), Number(generation)], ['other-dataset', 1]].sort());
});
