import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriveImports } from '../../src/shared/features/files/transfers/driveImports';
import { createDriveJob } from '../../src/shared/features/files/transfers/driveJob';
import { importMessage, type DriveCopyFailure } from '../../src/shared/features/files/transfers/driveMessages';
import { ModuleDeletedError } from '../../src/shared/sync/liveRecords';
import type { PickedFile } from '../../src/shared/sync/drive/driveTransport';
import { FakeDrive } from '../helpers/fakeDrive';

const MiB = 1024 * 1024;
const bytes = (size: number, fill = 1) => new Uint8Array(size).fill(fill);

function setup() {
  const drive = new FakeDrive();
  const job = createDriveJob();
  const added: { moduleId: string | null; folderId: string | null; filename: string; type: string; size: number }[] = [];
  const allowed = { account: drive.accountSub as string | null, reason: null as DriveCopyFailure | null };
  const options = { currentAccount: () => allowed.account, mayTransfer: async (confirmed: boolean) => confirmed ? null : allowed.reason, connect: async (): Promise<FakeDrive | null> => drive,
    add: async (file: { moduleId: string | null; folderId: string | null; filename: string; contents: Blob }) => {
      added.push({ moduleId: file.moduleId, folderId: file.folderId, filename: file.filename, type: file.contents.type, size: file.contents.size });
    } };
  const imports = () => {
    const engine = createDriveImports(options);
    return { check: async (ids: string[]) => (await job.start(run => engine.check(run, ids)))!,
      run: (files: PickedFile[], moduleId: string | null, confirmed = false) => job.start(run => engine.run(run, files, { moduleId, folderId: 'w3' }, confirmed)) };
  };
  return { drive, job, added, options, allowed, imports };
}

test('picked files are added to the folder under their Drive names', async () => {
  const { drive, added, imports } = setup();
  await drive.pick('p1', 'Slides.pdf', bytes(20 * MiB));
  await drive.pick('p2', 'Board', bytes(10), { mimeType: 'image/png' });
  const { files, refused } = await imports().check(['p1', 'p2']);
  assert.deepEqual(refused, []);
  assert.deepEqual((await imports().run(files, 'm1'))!, { added: 2, refused: [], stopped: null });
  assert.deepEqual(added, [
    { moduleId: 'm1', folderId: 'w3', filename: 'Slides.pdf', type: 'application/pdf', size: 20 * MiB },
    { moduleId: 'm1', folderId: 'w3', filename: 'Board', type: 'image/png', size: 10 },
  ]);
});

test('the wrong type, an empty file, one that is too large and one Drive refuses are left out before downloading', async () => {
  const { drive, imports } = setup();
  await drive.pick('doc', 'Essay', bytes(0), { mimeType: 'application/vnd.google-apps.document' });
  await drive.pick('empty', 'Empty.pdf', bytes(0));
  await drive.pick('huge', 'Huge.pdf', bytes(1), { size: 51 * MiB });
  await drive.pick('ok', 'Ok.pdf', bytes(5));
  const { files, refused, stopped } = await imports().check(['doc', 'empty', 'huge', 'gone', 'ok']);
  assert.equal(stopped, null);
  assert.deepEqual(files.map(file => file.id), ['ok']);
  assert.deepEqual(refused.map(item => item.name), ['Essay', 'Empty.pdf', 'Huge.pdf', null]);
  assert.match(refused[2].reason, /50 MB/);
  assert.equal(drive.ranges.length, 0);
});

test('a download that doesn’t match its checksum is refused, and the others are still added', async () => {
  const { drive, added, imports } = setup();
  await drive.pick('bad', 'Bad.pdf', bytes(10), { sha256: 'a'.repeat(64) });
  await drive.pick('ok', 'Ok.pdf', bytes(5));
  const { files } = await imports().check(['bad', 'ok']);
  const result = (await imports().run(files, null))!;
  assert.equal(result.added, 1);
  assert.deepEqual(result.refused.map(item => item.name), ['Bad.pdf']);
  assert.deepEqual(added.map(file => file.filename), ['Ok.pdf']);
});

test('a module deleted meanwhile ends the add and says so', async () => {
  const { drive, options, imports } = setup();
  await drive.pick('p1', 'A.pdf', bytes(5));
  await drive.pick('p2', 'B.pdf', bytes(5));
  options.add = async () => { throw new ModuleDeletedError(); };
  const { files } = await imports().check(['p1', 'p2']);
  const result = (await imports().run(files, 'm1'))!;
  assert.deepEqual({ added: result.added, stopped: result.stopped }, { added: 0, stopped: 'failed' });
  assert.equal(result.refused.length, 2);
  assert.match(importMessage(result)!.message, /The folder was deleted\./);
  assert.equal(drive.ranges.length, 1);
});

test('switching account during an add stops it', async () => {
  const { drive, options, added, imports } = setup();
  await drive.pick('p1', 'A.pdf', bytes(5));
  await drive.pick('p2', 'B.pdf', bytes(5));
  const { files } = await imports().check(['p1', 'p2']);
  let connects = 0;
  options.connect = async () => connects++ === 0 ? drive : new FakeDrive('account-b');
  assert.equal((await imports().run(files, null))!.stopped, 'reconnect');
  assert.equal(added.length, 1);
});

test('disconnecting or moving to mobile data during a download adds nothing more', async () => {
  const { drive, allowed, added, imports } = setup();
  await drive.pick('p1', 'A.pdf', bytes(20 * MiB));
  const { files } = await imports().check(['p1']);
  const download = drive.downloadRange.bind(drive);
  drive.downloadRange = async (...range) => { allowed.reason = 'mobile-data'; return download(...range); };
  assert.equal((await imports().run(files, null))!.stopped, 'mobile-data');
  assert.equal(drive.ranges.length, 1);
  drive.downloadRange = async (...range) => { allowed.account = null; return download(...range); };
  assert.equal((await imports().run(files, null, true))!.stopped, 'reconnect');
  assert.deepEqual(added, []);
});

test('missing or ended access stops it', async () => {
  const { drive, options, imports } = setup();
  await drive.pick('p1', 'A.pdf', bytes(5));
  const { files } = await imports().check(['p1']);
  drive.missingFileAccess = true;
  assert.equal((await imports().check(['p1'])).stopped, 'not-allowed');
  options.connect = async () => null;
  assert.equal((await imports().check(['p1'])).stopped, 'reconnect');
  assert.equal((await imports().run(files, null))!.stopped, 'reconnect');
});

test('Cancel stops before the next range and adds nothing partial', async () => {
  const { drive, job, added, imports } = setup();
  await drive.pick('p1', 'A.pdf', bytes(20 * MiB));
  const download = drive.downloadRange.bind(drive);
  drive.downloadRange = async (id, start, end) => { job.cancel(); return download(id, start, end); };
  const { files } = await imports().check(['p1']);
  assert.equal((await imports().run(files, null))!.stopped, 'cancelled');
  assert.equal(drive.ranges.length, 1);
  assert.deepEqual(added, []);
});

test('the result names what couldn’t be added', () => {
  const said = (more: object) => importMessage({ added: 0, refused: [], stopped: null, ...more } as Parameters<typeof importMessage>[0])?.message;
  assert.equal(said({ added: 3 }), 'Added 3 files from Google Drive.');
  assert.equal(said({ added: 1 }), 'Added 1 file from Google Drive.');
  assert.equal(said({ added: 1, refused: [{ name: 'Brief.pdf', reason: 'This file is empty.' }] }), 'Couldn’t add Brief.pdf from Google Drive. This file is empty. The other 1 was added.');
  const large = 'Files can be up to 50 MB.';
  const refused = (...names: (string | null)[]) => names.map(name => ({ name, reason: large }));
  assert.equal(said({ added: 10, refused: refused('A.pdf', 'B.pdf') }), 'Couldn’t add A.pdf and B.pdf from Google Drive. Files can be up to 50 MB. The other 10 were added.');
  assert.equal(said({ added: 1, refused: refused('A.pdf', 'B.pdf', 'C.pdf', null) }), 'Couldn’t add A.pdf, B.pdf and 2 more from Google Drive. Files can be up to 50 MB. The other 1 was added.');
  assert.equal(said({ refused: [{ name: 'A.pdf', reason: large }, { name: 'B.pdf', reason: '' }] }), 'Couldn’t add A.pdf and B.pdf from Google Drive.');
  assert.equal(said({ refused: [{ name: null, reason: '' }, { name: null, reason: '' }] }), 'Couldn’t add 2 files from Google Drive.');
  assert.equal(said({ added: 3, stopped: 'offline' }), 'Added 3 files from Google Drive, then stopped. You’re offline. Connect to use Google Drive.');
  assert.match(said({ stopped: 'mobile-data' })!, /mobile data/);
  assert.equal(said({ stopped: 'reconnect' }), 'Reconnect Google in Account to use Google Drive.');
  assert.equal(said({ stopped: 'cancelled', refused: [{ name: 'A.pdf', reason: '' }] }), undefined);
  assert.equal(said({}), undefined);
});
