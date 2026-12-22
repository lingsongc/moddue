import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createAcademicRepository } from '../../src/shared/features/academic/data-access/academicRepository';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createContentCache } from '../../src/shared/features/files/transfers/contentCache';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { createTestDriver } from '../helpers/sqliteDriver';

const minute = 60_000;
const pdf = (size: number) => new Blob([new Uint8Array(size)], { type: 'application/pdf' });

// Files whose contents are all in Drive unless a test says otherwise, opened at times a fake clock sets.
async function setup({ connected = true } = {}) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  if (connected) await db.execute("INSERT INTO connected_google_account VALUES (1, 'account-a', 'a@example.com')");
  const academic = createAcademicRepository('cache', { openDatabase: async () => db });
  const { handbook } = await academic.saveHandbook({ id: 'handbook', name: 'Sample', educationLevel: 'university', studyYear: 2,
    academicPeriod: 'semester-1', academicYear: '2026/27', institution: null, programmeOrLevel: null, startDate: null, endDate: null,
    teachingPeriod: null, specialWeeks: [] }, 'timetable');
  await academic.saveModule({ module: { schemaVersion: 1, id: 'm', appDataId: handbook.appDataId, handbookId: 'handbook',
    code: 'CS2040S', name: null, colour: 'sky' }, slots: [], removedSlots: [] });
  const contents = createMemoryContentStore();
  const files = createAttachmentRepository(contents, 'cache', { openDatabase: async () => db });
  const clock = { now: 1_000 * minute };
  const cache = (limitBytes = 250) => createContentCache({ database: db, contents, limitBytes, now: () => clock.now });
  const scope = await readLocalScope(db);
  const add = async (id: string, size: number, openedAt: number, { moduleId = 'm' as string | null, uploaded = 'done' as string | null } = {}) => {
    const file = await files.add({ id, moduleId, filename: `${id}.pdf`, contents: pdf(size) });
    const ref = file.attachment.contentRef;
    await db.execute('UPDATE attachment_contents SET last_opened_at = ? WHERE content_ref = ?', [openedAt, ref]);
    if (uploaded) await db.execute(`INSERT INTO attachment_uploads VALUES (?, ?, ?, 'drive-id', NULL, ?, NULL)`,
      [scope.appDataId, scope.generation, ref, uploaded]);
    return ref;
  };
  const here = async () => (await files.list()).files.filter(file => file.onDevice).map(file => file.attachment.id).sort();
  return { db, files, academic, contents, clock, cache, add, here };
}

test('copies past the limit are cleared least recently opened first, and the files then say they aren’t on this device', async () => {
  const { cache, add, here, contents } = await setup();
  const oldest = await add('old', 100, 1 * minute);
  await add('mid', 100, 2 * minute);
  await add('new', 100, 3 * minute);
  assert.equal(await cache().trim(), 100);
  assert.deepEqual(await here(), ['mid', 'new']);
  assert.equal(await contents.size(oldest), null);
  assert.equal(await cache().trim(), 0);
});

test('available-offline files, by file or by folder, are never cleared and don’t count toward the limit', async () => {
  const { files, cache, add, here } = await setup();
  await add('kept', 200, 1 * minute);
  await add('general', 200, 2 * minute, { moduleId: null });
  await add('a', 100, 3 * minute);
  await add('b', 100, 4 * minute);
  await files.setAvailableOffline({ kind: 'file', id: 'kept' }, true);
  await files.setAvailableOffline({ kind: 'folder', moduleId: null }, true);
  assert.equal(await cache().trim(), 0);
  assert.equal(await cache().clear(), 200);
  assert.deepEqual(await here(), ['general', 'kept']);
});

test('contents only on this device are never cleared: no Google account, upload waiting or failed', async () => {
  const signedOut = await setup({ connected: false });
  await signedOut.add('a', 300, 1 * minute);
  assert.equal(await signedOut.cache().clear(), 0);
  const { cache, add, here } = await setup();
  await add('waiting', 300, 1 * minute, { uploaded: null });
  await add('uploading', 300, 1 * minute, { uploaded: 'uploading' });
  await add('failed', 300, 1 * minute, { uploaded: 'failed' });
  assert.equal(await cache().trim(), 0);
  assert.equal(await cache().clear(), 0);
  assert.deepEqual(await here(), ['failed', 'uploading', 'waiting']);
});

test('copies opened in the last 10 minutes are kept by trimming but cleared by Clear downloaded files', async () => {
  const { clock, cache, add, here } = await setup();
  await add('a', 200, clock.now - 9 * minute);
  await add('b', 200, clock.now - 5 * minute);
  assert.equal(await cache().trim(), 0);
  assert.equal(await cache().clear(), 400);
  assert.deepEqual(await here(), []);
});

test('a deleted file in an available-offline folder becomes clearable, and Restore keeps it again', async () => {
  const { files, cache, add, here } = await setup();
  await add('a', 100, 1 * minute);
  await add('b', 100, 1 * minute);
  await files.setAvailableOffline({ kind: 'folder', moduleId: 'm' }, true);
  await files.remove('a');
  await files.restore('a');
  assert.equal(await cache(0).trim(), 0);
  await files.remove('a');
  assert.equal(await cache(0).trim(), 100);
  await files.restore('a');
  assert.deepEqual(await here(), ['b']);
});

test('storage used counts every stored copy and the available-offline part', async () => {
  const { files, cache, add } = await setup({ connected: false });
  await add('a', 100, 1 * minute);
  await add('b', 250, 1 * minute, { moduleId: null });
  assert.deepEqual(await cache().usage(), { totalBytes: 350, offlineBytes: 0, onlyHereBytes: 350 });
  await files.setAvailableOffline({ kind: 'folder', moduleId: null }, true);
  assert.deepEqual(await cache().usage(), { totalBytes: 350, offlineBytes: 250, onlyHereBytes: 100 });
});

test('storage used says how much is only on this device, which Clear downloaded files never clears', async () => {
  const { cache, add } = await setup();
  await add('inDrive', 100, 1 * minute);
  await add('waiting', 40, 1 * minute, { uploaded: null });
  assert.deepEqual(await cache().usage(), { totalBytes: 140, offlineBytes: 0, onlyHereBytes: 40 });
});

test('trims that start together clear only down to the limit', async () => {
  const { cache, add, here } = await setup();
  for (const [id, at] of [['a', 1], ['b', 2], ['c', 3], ['d', 4]] as const) await add(id, 100, at * minute);
  const shared = cache();
  await Promise.all([shared.trim(), shared.trim(), shared.trim()]);
  assert.deepEqual(await here(), ['c', 'd']);
});
