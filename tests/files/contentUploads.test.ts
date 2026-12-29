import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../../src/shared/data/sqlite/database';
import { migrateDatabase } from '../../src/shared/data/sqlite/migrations';
import { createMemoryContentStore } from '../../src/shared/features/files/data-access/attachmentContentStore';
import { createAttachmentRepository } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createContentUploader } from '../../src/shared/features/files/transfers/contentUploads';
import { createTransferProgress } from '../../src/shared/features/files/transfers/transferProgress';
import { DriveTransportError } from '../../src/shared/sync/drive/driveTransport';
import { TransportSessionEndedError } from '../../src/shared/sync/drive/recordTransportStore';
import { readLocalScope } from '../../src/shared/sync/localRecords';
import { FakeDrive } from '../helpers/fakeDrive';
import { createTestDriver } from '../helpers/sqliteDriver';

const MiB = 1024 * 1024;
const pdf = (size: number, fill = 7) => new Blob([new Uint8Array(size).fill(fill)], { type: 'application/pdf' });

async function setup(options: { connected?: boolean } = {}) {
  const db = createDatabase(createTestDriver());
  await migrateDatabase(db);
  if (options.connected !== false) await db.execute("INSERT INTO connected_google_account VALUES (1, 'account-a', 'a@example.com')");
  const contents = createMemoryContentStore();
  const files = createAttachmentRepository(contents, 'uploads', { openDatabase: async () => db });
  const local = await readLocalScope(db);
  const scope = { accountSub: 'account-a', ...local };
  const drive = new FakeDrive();
  const progress = createTransferProgress();
  const uploader = (more: Partial<Parameters<typeof createContentUploader>[0]> = {}) => createContentUploader({
    database: db, contents, transport: drive, scope, allowed: async () => 'yes', progress, ...more,
  });
  const transfer = async (id: string) => (await files.list()).files.find(file => file.attachment.id === id)!.transfer;
  return { db, contents, files, scope, drive, progress, uploader, transfer };
}

test('a file uploads in pieces and is then marked done with what Drive stored', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
  const result = await uploader().run();
  assert.deepEqual(result, { uploaded: 1, more: false, waitingForWifi: false });
  assert.equal(drive.pieces, 3);
  assert.equal(drive.contentFiles.size, 1);
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
  assert.deepEqual(await uploader().run(), { uploaded: 0, more: false, waitingForWifi: false });
});

test('a run stops at its budget and the next run continues from what Drive holds', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  assert.deepEqual(await uploader({ budgetBytes: 8 * MiB }).run(), { uploaded: 0, more: true, waitingForWifi: false });
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
  drive.keepOfNextPiece = MiB;
  await uploader({ budgetBytes: 8 * MiB }).run();
  await uploader().run();
  assert.equal(drive.sessionsStarted, 1);
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
  assert.equal(drive.contentFiles.get([...drive.contentFiles.keys()][0])!.bytes.every(byte => byte === 7), true);
});

test('a lost reply to the last piece is settled by asking Drive, without a second upload', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  drive.loseNextPieceReply = true;
  assert.deepEqual(await uploader().run(), { uploaded: 0, more: false, waitingForWifi: false });
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
  assert.equal(drive.sessionsStarted, 1);
  assert.equal(drive.pieces, 1);
});

test('a session Drive dropped starts again under a new file', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  await uploader({ budgetBytes: 8 * MiB }).run();
  drive.sessions.clear();
  await uploader().run();
  assert.equal(drive.sessionsStarted, 2);
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
});

test('a session Google keeps refusing starts again, and the files after it still upload', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  await uploader({ budgetBytes: 8 * MiB }).run();
  await files.add({ id: 'f2', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  for (const url of drive.sessions.keys()) drive.brokenSessions.add(url);
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
  assert.deepEqual(await transfer('f2'), { kind: 'done' });
});

test('a connection that drops while asking Drive keeps the session', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  await uploader({ budgetBytes: 8 * MiB }).run();
  drive.offline = true;
  assert.deepEqual(await uploader().run(), { uploaded: 0, more: false, waitingForWifi: false });
  drive.offline = false;
  drive.dropNextStatus = true;
  await uploader().run();
  assert.equal(drive.sessionsStarted, 1);
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
});

test('a piece this device reads short is never sent, and the file fails until Retry', async () => {
  const { files, contents, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  const short = { ...contents, readRange: async (ref: string, start: number, end: number) => start ? new Blob([]) : contents.readRange(ref, start, end) };
  await uploader({ contents: short }).run();
  assert.equal(drive.pieces, 1);
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: false });
  await files.retryUpload('f1');
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
});

test('a full Drive fails the upload until Retry, and a dropped connection just waits', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  drive.offline = true;
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
  drive.offline = false;
  drive.quotaFull = true;
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: true });
  drive.quotaFull = false;
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: true });
  await files.retryUpload('f1');
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
});

test('contents that changed on this device are never sent', async () => {
  const { files, contents, drive, uploader, transfer } = await setup();
  const added = await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  await contents.write(added.attachment.contentRef, pdf(1000, 9));
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: false });
  assert.equal(drive.sessionsStarted, 0);
});

test('on mobile data under Wi‑Fi only nothing is sent and the run says it is waiting for Wi‑Fi', async () => {
  const { files, drive, uploader, progress } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  assert.deepEqual(await uploader({ allowed: async () => 'ask' }).run(), { uploaded: 0, more: false, waitingForWifi: true });
  assert.equal(drive.sessionsStarted, 0);
  assert.equal(progress.waitingForWifi(), true);
  await uploader().run();
  assert.equal(progress.waitingForWifi(), false);
});

test('a run whose session ended stops before sending more', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  let checks = 0;
  await assert.rejects(uploader({ guard: async () => { if (++checks > 2) throw new TransportSessionEndedError(); } }).run(), TransportSessionEndedError);
  assert.ok(drive.pieces < 3);
  assert.deepEqual(await transfer('f1'), { kind: 'waiting' });
});

test('a deleted file still uploads, so Restore works on other devices', async () => {
  const { files, drive, uploader } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  await files.remove('f1');
  assert.equal((await uploader().run()).uploaded, 1);
  assert.equal(drive.contentFiles.size, 1);
});

test('without a connected Google account files show no upload state', async () => {
  const { files, transfer } = await setup({ connected: false });
  await files.add({ id: 'f1', moduleId: null, filename: 'Notes.pdf', contents: pdf(1000) });
  assert.deepEqual(await transfer('f1'), { kind: 'none' });
});

test('one file Drive refuses or this device cannot read fails alone, and the files after it still upload', async () => {
  const { files, contents, drive, uploader, transfer } = await setup();
  const first = await files.add({ id: 'f1', moduleId: null, filename: 'A.pdf', contents: pdf(1000) });
  await files.add({ id: 'f2', moduleId: null, filename: 'B.pdf', contents: pdf(1000, 8) });
  await files.add({ id: 'f3', moduleId: null, filename: 'C.pdf', contents: pdf(1000, 9) });
  const refusedRef = first.attachment.contentRef;
  const startUpload = drive.startUpload.bind(drive);
  drive.startUpload = async (fileId, source, tags) => {
    if (tags.contentRef === refusedRef) throw new DriveTransportError(400, 'badRequest');
    return startUpload(fileId, source, tags);
  };
  const unreadable = (await files.list()).files.find(file => file.attachment.id === 'f2')!.attachment.contentRef;
  const digest = contents.digest.bind(contents);
  contents.digest = async ref => { if (ref === unreadable) throw new Error('read failed'); return digest(ref); };
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: false });
  assert.deepEqual(await transfer('f2'), { kind: 'failed', quota: false });
  assert.deepEqual(await transfer('f3'), { kind: 'done' });
});

test('Retry after a full Drive continues the upload from where it stopped', async () => {
  const { files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'Big.pdf', contents: pdf(20 * MiB) });
  assert.deepEqual(await uploader({ budgetBytes: 8 * MiB }).run(), { uploaded: 0, more: true, waitingForWifi: false });
  drive.quotaFull = true;
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'failed', quota: true });
  drive.quotaFull = false;
  await files.retryUpload('f1');
  await uploader().run();
  assert.deepEqual(await transfer('f1'), { kind: 'done' });
  assert.equal(drive.sessionsStarted, 1);
  // One piece sent, one refused while Drive was full, and the last two after Retry.
  assert.equal(drive.pieces, 4);
});

test('a database error leaves the file waiting, the files after it upload, and the next run sends it without Retry', async () => {
  const { db, files, drive, uploader, transfer } = await setup();
  await files.add({ id: 'f1', moduleId: null, filename: 'A.pdf', contents: pdf(1000) });
  await files.add({ id: 'f2', moduleId: null, filename: 'B.pdf', contents: pdf(1000, 8) });
  let failures = 1;
  const failing = { ...db, transaction: (async work => {
    if (failures-- > 0) throw new Error('database is locked');
    return db.transaction(work);
  }) as typeof db.transaction };
  await assert.rejects(uploader({ database: failing }).run(), /database is locked/);
  assert.deepEqual([await transfer('f1'), await transfer('f2')].map(state => state.kind).sort(), ['done', 'waiting']);
  assert.equal((await uploader().run()).uploaded, 1);
  assert.deepEqual([await transfer('f1'), await transfer('f2')], [{ kind: 'done' }, { kind: 'done' }]);
  assert.equal(drive.contentFiles.size, 2);
});
