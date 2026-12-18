import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createContentDownloader } from '../../src/shared/features/files/transfers/contentDownloads';
import { createContentUploader } from '../../src/shared/features/files/transfers/contentUploads';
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
  const version = added.version!;
  await db.execute('DELETE FROM attachment_contents');
  await db.execute('DELETE FROM attachment_uploads');
  await contents.remove(version.contentRef);
  drive.ranges = [];
  const connection = { value: { transport: drive, scope } as { transport: FakeDrive; scope: typeof scope } | null };
  const downloader = () => createContentDownloader({ database: db, contents, transport: async () => connection.value });
  const listed = async () => (await files.list()).files[0];
  return { db, contents, files, drive, scope, version, downloader, connection, listed };
}

test('a file that is not on this device downloads, opens with the same bytes and is never uploaded again', async () => {
  const { files, version, downloader, listed } = await setup();
  assert.equal((await listed()).onDevice, false);
  assert.deepEqual(await downloader().download(version), { status: 'done' });
  const file = await listed();
  assert.equal(file.onDevice, true);
  assert.deepEqual(file.transfer, { kind: 'done' });
  const opened = await files.contents('f1');
  assert.ok(opened.status === 'ok' && opened.source.kind === 'blob');
  assert.equal(opened.status === 'ok' && opened.source.kind === 'blob' && (await opened.source.blob.arrayBuffer()).byteLength, 1000);
});

test('a download that stopped continues from what is already on this device', async () => {
  const { drive, version, downloader, listed } = await setup(20 * MiB);
  drive.failRangeAfter = 1;
  assert.deepEqual(await downloader().download(version), { status: 'failed' });
  assert.equal((await listed()).onDevice, false);
  drive.failRangeAfter = null;
  drive.ranges = [];
  assert.deepEqual(await downloader().download(version), { status: 'done' });
  assert.deepEqual(drive.ranges, [[8 * MiB, 16 * MiB], [16 * MiB, 20 * MiB]]);
});

test('a copy in Drive with the wrong bytes is skipped for a good one, and only bad copies mean damaged', async () => {
  const { drive, scope, version, downloader, listed, contents } = await setup();
  drive.checksums = false;
  const good = drive.contentFiles.get([...drive.contentFiles.keys()][0])!;
  drive.contentFiles.clear();
  drive.putContent('bad', scope, version.contentRef, new Uint8Array(1000).fill(9));
  assert.deepEqual(await downloader().download(version), { status: 'damaged' });
  assert.equal(await contents.size(version.contentRef), null);
  assert.equal((await listed()).onDevice, false);
  drive.putContent('good', scope, version.contentRef, good.bytes);
  assert.deepEqual(await downloader().download(version), { status: 'done' });
});

test('contents not in Drive yet, no Google account and a full device each say so', async () => {
  const { db, drive, version, downloader, connection } = await setup();
  const uploaded = new Map(drive.contentFiles);
  drive.contentFiles.clear();
  assert.deepEqual(await downloader().download(version), { status: 'not-uploaded' });
  for (const [id, file] of uploaded) drive.contentFiles.set(id, file);
  const full = createContentDownloader({ database: db, contents: createMemoryContentStore({ capacity: 10 }), transport: async () => connection.value });
  assert.deepEqual(await full.download(version), { status: 'full' });
  connection.value = null;
  assert.deepEqual(await downloader().download(version), { status: 'not-connected' });
});

test('opening twice while a file downloads makes one download', async () => {
  const { drive, version, downloader } = await setup();
  const once = downloader();
  const [first, second] = await Promise.all([once.download(version), once.download(version)]);
  assert.deepEqual(first, { status: 'done' });
  assert.deepEqual(second, { status: 'done' });
  assert.equal(drive.ranges.length, 1);
});

test('a download for a dataset this device has left records nothing', async () => {
  const { db, version, downloader, listed } = await setup();
  const download = downloader().download(version);
  await db.execute("UPDATE app_data SET generation = generation + 1");
  assert.deepEqual(await download, { status: 'failed' });
  await db.execute("UPDATE app_data SET generation = generation - 1");
  assert.equal((await listed()).onDevice, false);
});
