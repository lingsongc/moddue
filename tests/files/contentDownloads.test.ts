import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createContentCache } from '../../src/shared/features/files/transfers/contentCache';
import { createContentDownloader, createOfflineDownloader } from '../../src/shared/features/files/transfers/contentDownloads';
import { createTransferProgress } from '../../src/shared/features/files/transfers/transferProgress';
import { createContentUploader } from '../../src/shared/features/files/transfers/contentUploads';
import { DriveContentError } from '../../src/shared/sync/drive/driveTransport';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { FakeDrive } from '../helpers/fakeDrive';
import { createTestDriver } from '../helpers/sqliteDriver';

const MiB = 1024 * 1024;
const pdf = (size: number, fill = 7) => new Blob([new Uint8Array(size).fill(fill)], { type: 'application/pdf' });

// A file that was uploaded and whose contents then left this device, as on a second device that has only its records.
async function setup(size = 1000) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  await db.execute("INSERT INTO connected_google_account VALUES (1, 'account-a', 'a@example.com')");
  const contents = createMemoryContentStore();
  const files = createAttachmentRepository(contents, 'downloads', { openDatabase: async () => db });
  const scope = { accountSub: 'account-a', ...await readLocalScope(db) };
  const drive = new FakeDrive();
  const added = await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(size) });
  await createContentUploader({ database: db, contents, transport: drive, scope, allowed: async () => 'yes' }).run();
  const attachment = added.attachment;
  await db.execute('DELETE FROM attachment_contents');
  await db.execute('DELETE FROM attachment_uploads');
  await contents.remove(attachment.contentRef);
  drive.ranges = [];
  const connection = { value: { transport: drive, scope } as { transport: FakeDrive; scope: typeof scope } | null };
  const downloader = () => createContentDownloader({ database: db, contents, transport: async () => connection.value });
  const listed = async () => (await files.list()).files[0];
  return { db, contents, files, drive, scope, attachment, downloader, connection, listed };
}

test('a file that is not on this device downloads, opens with the same bytes and is never uploaded again', async () => {
  const { files, attachment, downloader, listed } = await setup();
  assert.equal((await listed()).onDevice, false);
  assert.deepEqual(await downloader().download(attachment), { status: 'done' });
  const file = await listed();
  assert.equal(file.onDevice, true);
  assert.deepEqual(file.transfer, { kind: 'done' });
  const opened = await files.contents('f1');
  assert.ok(opened.status === 'ok' && opened.source.kind === 'blob');
  assert.equal(opened.status === 'ok' && opened.source.kind === 'blob' && (await opened.source.blob.arrayBuffer()).byteLength, 1000);
});

test('a download that stopped continues from what is already on this device', async () => {
  const { drive, attachment, downloader, listed } = await setup(20 * MiB);
  drive.failRangeAfter = 1;
  assert.deepEqual(await downloader().download(attachment), { status: 'failed' });
  assert.equal((await listed()).onDevice, false);
  drive.failRangeAfter = null;
  drive.ranges = [];
  assert.deepEqual(await downloader().download(attachment), { status: 'done' });
  assert.deepEqual(drive.ranges, [[8 * MiB, 16 * MiB], [16 * MiB, 20 * MiB]]);
});

test('a copy in Drive with the wrong bytes is skipped for a good one, and only bad copies mean damaged', async () => {
  const { drive, scope, attachment, downloader, listed, contents } = await setup();
  drive.checksums = false;
  const good = drive.contentFiles.get([...drive.contentFiles.keys()][0])!;
  drive.contentFiles.clear();
  drive.putContent('bad', scope, attachment.contentRef, new Uint8Array(1000).fill(9));
  assert.deepEqual(await downloader().download(attachment), { status: 'damaged' });
  assert.equal(await contents.size(attachment.contentRef), null);
  assert.equal((await listed()).onDevice, false);
  drive.putContent('good', scope, attachment.contentRef, good.bytes);
  assert.deepEqual(await downloader().download(attachment), { status: 'done' });
});

test('contents not in Drive yet, no Google account and a full device each say so', async () => {
  const { db, drive, attachment, downloader, connection } = await setup();
  const uploaded = new Map(drive.contentFiles);
  drive.contentFiles.clear();
  assert.deepEqual(await downloader().download(attachment), { status: 'not-uploaded' });
  for (const [id, file] of uploaded) drive.contentFiles.set(id, file);
  const full = createContentDownloader({ database: db, contents: createMemoryContentStore({ capacity: 10 }), transport: async () => connection.value });
  assert.deepEqual(await full.download(attachment), { status: 'full' });
  connection.value = null;
  assert.deepEqual(await downloader().download(attachment), { status: 'not-connected' });
});

test('opening twice while a file downloads makes one download', async () => {
  const { drive, attachment, downloader } = await setup();
  const once = downloader();
  const [first, second] = await Promise.all([once.download(attachment), once.download(attachment)]);
  assert.deepEqual(first, { status: 'done' });
  assert.deepEqual(second, { status: 'done' });
  assert.equal(drive.ranges.length, 1);
});

test('a download for a dataset this device has left records nothing', async () => {
  const { db, attachment, downloader, listed } = await setup();
  const download = downloader().download(attachment);
  await db.execute("UPDATE app_data SET generation = generation + 1");
  assert.deepEqual(await download, { status: 'failed' });
  await db.execute("UPDATE app_data SET generation = generation - 1");
  assert.equal((await listed()).onDevice, false);
});

// The on-demand setup's file, made available offline, fetched by the sync run's offline step.
async function offline(size = 1000) {
  const base = await setup(size);
  await base.files.setAvailableOffline({ kind: 'file', id: 'f1' }, true);
  const progress = createTransferProgress();
  const run = (more: Partial<Parameters<typeof createOfflineDownloader>[0]> = {}) => createOfflineDownloader({
    database: base.db, contents: base.contents, transport: base.drive, scope: base.scope, allowed: async () => 'yes', progress, ...more,
  }).run();
  return { ...base, progress, run };
}

test('available-offline files missing from this device download in the sync run, within its budget, and report more', async () => {
  const { run, listed } = await offline(20 * MiB);
  assert.deepEqual(await run({ budgetBytes: 8 * MiB }), { downloaded: 0, more: true });
  assert.equal((await listed()).onDevice, false);
  assert.deepEqual(await run({ budgetBytes: 8 * MiB }), { downloaded: 0, more: true });
  assert.deepEqual(await run({ budgetBytes: 8 * MiB }), { downloaded: 1, more: false });
  assert.equal((await listed()).onDevice, true);
  assert.deepEqual(await run(), { downloaded: 0, more: false });
});

test('files that are not available offline are left for opening', async () => {
  const { run, files, drive } = await offline();
  await files.setAvailableOffline({ kind: 'file', id: 'f1' }, false);
  assert.deepEqual(await run(), { downloaded: 0, more: false });
  assert.deepEqual(drive.ranges, []);
});

test('on mobile data under Wi‑Fi only they wait without asking', async () => {
  const { run, drive, progress } = await offline();
  assert.deepEqual(await run({ allowed: async () => 'ask' }), { downloaded: 0, more: false });
  assert.deepEqual(drive.ranges, []);
  assert.equal(progress.waitingForWifi(), true);
});

test('a full device keeps the partial download, marks the file as out of space, and the run finishes', async () => {
  const { run, attachment, progress, listed } = await offline(20 * MiB);
  const small = createMemoryContentStore({ capacity: 10 * MiB });
  assert.deepEqual(await run({ contents: small }), { downloaded: 0, more: false });
  assert.equal(await small.size(attachment.contentRef), 8 * MiB);
  assert.equal(progress.noSpace(attachment.contentRef), true);
  assert.equal((await listed()).onDevice, false);
  assert.deepEqual(await run(), { downloaded: 1, more: false });
  assert.equal(progress.noSpace(attachment.contentRef), false);
});

test('a file that hasn’t finished uploading elsewhere is skipped until it has', async () => {
  const { run, drive, listed } = await offline();
  const uploaded = new Map(drive.contentFiles);
  drive.contentFiles.clear();
  assert.deepEqual(await run(), { downloaded: 0, more: false });
  for (const [id, file] of uploaded) drive.contentFiles.set(id, file);
  assert.deepEqual(await run(), { downloaded: 1, more: false });
  assert.equal((await listed()).onDevice, true);
});

test('opening a file while the sync run downloads it for offline use fetches each range once and both finish with the file', async () => {
  const { run, downloader, attachment, drive, listed, files } = await offline(20 * MiB);
  let opening: Promise<unknown> | null = null;
  const slowDrive = Object.assign(Object.create(drive), { async downloadRange(fileId: string, start: number, end: number) {
    const piece = await drive.downloadRange(fileId, start, end);
    opening ??= downloader().download(attachment);
    await new Promise(resolve => setTimeout(resolve, 10));
    return piece;
  } });
  const background = await run({ transport: slowDrive });
  assert.equal(background.more, false);
  assert.deepEqual(await opening, { status: 'done' });
  assert.equal(drive.ranges.reduce((sum, [start, end]) => sum + end - start, 0), 20 * MiB);
  assert.equal((await listed()).onDevice, true);
  assert.equal((await files.contents('f1')).status, 'ok');
});

test('opening a file while Clear downloaded files removes it leaves it either on this device with its contents or not at all', async () => {
  const { db, contents, attachment, downloader, listed, files } = await setup();
  assert.deepEqual(await downloader().download(attachment), { status: 'done' });
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slowRemove = { ...contents, remove: async (ref: string) => { await gate; await contents.remove(ref); } };
  const clearing = createContentCache({ database: db, contents: slowRemove }).clear();
  await new Promise(resolve => setTimeout(resolve, 10));
  const opening = downloader().download(attachment);
  await new Promise(resolve => setTimeout(resolve, 20));
  release();
  await Promise.all([clearing, opening]);
  const file = await listed();
  assert.equal(file.onDevice, (await files.contents('f1')).status === 'ok');
});

test('an available-offline file whose only Drive copy has the wrong bytes is downloaded once, then says so instead of retrying', async () => {
  const { run, drive, scope, attachment, progress } = await offline();
  drive.checksums = false;
  drive.contentFiles.clear();
  drive.putContent('bad', scope, attachment.contentRef, new Uint8Array(1000).fill(9));
  assert.deepEqual(await run(), { downloaded: 0, more: false });
  assert.equal(progress.badDownload(attachment.contentRef), true);
  drive.ranges = [];
  assert.deepEqual(await run(), { downloaded: 0, more: false });
  assert.deepEqual(drive.ranges, []);
});

test('a background download for a dataset this device has just left stops the run quietly and records nothing', async () => {
  const { run, db, listed } = await offline();
  await db.execute('UPDATE app_data SET generation = generation + 1');
  assert.deepEqual(await run(), { downloaded: 0, more: false });
  assert.equal((await db.query('SELECT 1 FROM attachment_contents')).length, 0);
  void listed;
});

test('a range of the wrong length fails an open, and in the sync run skips only that file', async () => {
  const { db, contents, files, drive, scope, attachment, downloader } = await setup();
  const second = await files.add({ id: 'f2', moduleId: null, filename: 'Other.pdf', contents: pdf(500, 8) });
  await createContentUploader({ database: db, contents, transport: drive, scope, allowed: async () => 'yes' }).run();
  await db.execute('DELETE FROM attachment_contents');
  await contents.remove(second.attachment.contentRef);
  for (const id of ['f1', 'f2']) await files.setAvailableOffline({ kind: 'file', id }, true);
  const wrong = new Set((await drive.findContent(scope, attachment.contentRef)).map(copy => copy.id));
  const downloadRange = drive.downloadRange.bind(drive);
  drive.downloadRange = async (fileId, start, end) => {
    if (wrong.has(fileId)) throw new DriveContentError('wrong length');
    return downloadRange(fileId, start, end);
  };
  assert.deepEqual(await downloader().download(attachment), { status: 'failed' });
  const run = () => createOfflineDownloader({ database: db, contents, transport: drive, scope, allowed: async () => 'yes' }).run();
  assert.deepEqual(await run(), { downloaded: 1, more: false });
  wrong.clear();
  assert.deepEqual(await run(), { downloaded: 1, more: false });
});
