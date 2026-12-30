import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createMemoryContentStore, sha256Hex, StorageFullError } from '../../src/shared/features/files/data-access/attachmentContentStore';
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import type { AnnotatedCopy } from '../../src/shared/features/pdf/engine/annotatedCopy';
import { createDriveCopies } from '../../src/shared/features/files/transfers/driveCopies';
import { createDriveJob } from '../../src/shared/features/files/transfers/driveJob';
import { saveMessage, type DriveCopyFailure } from '../../src/shared/features/files/transfers/driveMessages';
import { DriveTransportError } from '../../src/shared/sync/drive/driveTransport';
import { samples } from '../helpers/annotations';
import { FakeDrive } from '../helpers/fakeDrive';

const MiB = 1024 * 1024;
const folder = { moduleName: (id: string | null) => id === null ? 'General' : id === 'm1' ? 'CS2040S' : 'MA1521', foldersOf: (): { id: string; name: string }[] => [] };

async function setup(sizes: number[]) {
  const contents = createMemoryContentStore();
  const drive = new FakeDrive();
  const job = createDriveJob();
  const files: ListedFile[] = [];
  for (const [index, size] of sizes.entries()) {
    const id = `f${index + 1}`;
    const bytes = new Blob([new Uint8Array(size).fill(index + 1)]);
    await contents.write(`${id}-c`, bytes);
    files.push({ attachment: { schemaVersion: 1, id, appDataId: 'data', moduleId: 'm1', filename: `${id}.pdf`,
        mimeType: 'application/pdf', byteSize: size,
        sha256: await sha256Hex(bytes), contentRef: `${id}-c`, createdAt: '2026-12-01T00:00:00Z', folderId: null, embedded: false },
      onDevice: true, createdAt: 1, transfer: { kind: 'none' }, availableOffline: null, links: 0, annotated: false });
  }
  const allowed = { account: drive.accountSub as string | null, reason: null as DriveCopyFailure | null };
  const annotations = new Map<string, AnnotationRecord[]>();
  const drawn = { size: 20, make: null as (() => Promise<AnnotatedCopy | { outcome: 'no-picture' }>) | null };
  const options = { contents, today: () => '2027-01-12', annotationsOf: async (id: string) => annotations.get(id) ?? [],
    draw: async (): Promise<AnnotatedCopy | { outcome: 'no-picture' }> => drawn.make ? drawn.make() : { outcome: 'ok', bytes: new Uint8Array(drawn.size).fill(9) }, currentAccount: () => allowed.account, mayTransfer: async (confirmed: boolean) => confirmed ? null : allowed.reason, connect: async (): Promise<FakeDrive | null> => drive, ensure: async (_file: ListedFile) => ({ outcome: 'ok' }) };
  const copies = () => ({ save: (chosen: ListedFile[], into: typeof folder, confirmed = false) =>
    job.start(run => createDriveCopies(options).save(run, chosen, into, confirmed)) });
  const stored = async () => (await contents.list()).map(({ contentRef }) => contentRef).sort();
  return { contents, drive, job, files, options, allowed, copies, annotations, drawn, stored };
}
const none = { saved: 0, already: 0, failed: 0, stopped: null };

test('files are saved into their own module’s folder inside Moddue, and General’s into General', async () => {
  const { drive, files, copies } = await setup([10, 20 * MiB, 30, 40]);
  const [first, second, other, general] = files;
  other.attachment.moduleId = 'm2';
  general.attachment.moduleId = null;
  assert.deepEqual(await copies().save([first, second], folder), { ...none, saved: 2 });
  assert.deepEqual(drive.folders.get('m1'), { id: 'folder-m1', name: 'CS2040S', parentId: 'folder-root' });
  assert.equal(drive.folders.get('root')!.name, 'Moddue');
  assert.deepEqual(drive.savedCopies().map(copy => [copy.name, copy.folderId]), [['f1.pdf', 'folder-m1'], ['f2.pdf', 'folder-m1']]);
  await copies().save([other, general], folder);
  assert.equal(drive.folders.get('m2')!.name, 'MA1521');
  assert.equal(drive.folders.get('general')!.name, 'General');
  assert.deepEqual(drive.savedCopies().slice(2).map(copy => copy.folderId), [drive.folders.get('m2')!.id, drive.folders.get('general')!.id]);
});

test('files in folders are saved into the same folders in Drive, even when two share a name', async () => {
  const { drive, files, copies } = await setup([10, 11, 12]);
  const above: Record<string, { id: string; name: string }[]> = { f1: [], f2: [{ id: 'w3', name: 'Week 3' }, { id: 'a', name: 'Slides' }], f3: [{ id: 'b', name: 'Slides' }] };
  await copies().save(files, { ...folder, foldersOf: ((file: ListedFile) => above[file.attachment.id]) as typeof folder.foldersOf });
  const parentOf = (name: string) => drive.savedCopies().find(copy => copy.name === name)!.folderId;
  assert.equal(parentOf('f1.pdf'), 'folder-m1');
  assert.deepEqual(drive.folders.get('folder:a'), { id: parentOf('f2.pdf'), name: 'Slides', parentId: drive.folders.get('folder:w3')!.id });
  assert.equal(drive.folders.get('folder:w3')!.parentId, 'folder-m1');
  assert.deepEqual(drive.folders.get('folder:b'), { id: parentOf('f3.pdf'), name: 'Slides', parentId: 'folder-m1' });
});

test('repeating an interrupted save adds nothing twice', async () => {
  const { drive, files, options, copies } = await setup([10, 10, 10, 10]);
  options.ensure = async file => { if (file.attachment.id === 'f3') drive.offline = true; return { outcome: 'ok' }; };
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 2, failed: 2, stopped: 'failed' });
  drive.offline = false;
  options.ensure = async () => ({ outcome: 'ok' });
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 2, already: 2 });
  assert.equal(drive.savedCopies().length, 4);
});

test('a file that can’t be brought to this device counts as failed and the rest are saved', async () => {
  const { files, options, copies } = await setup([10, 10]);
  const ensured: string[] = [];
  options.ensure = async file => { ensured.push(file.attachment.id); return { outcome: file.attachment.id === 'f1' ? 'not-uploaded' : 'ok' }; };
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 1, failed: 1 });
  assert.deepEqual(ensured, ['f1', 'f2']);
});

test('contents that changed on this device are never saved', async () => {
  const { contents, drive, files, copies } = await setup([10]);
  await contents.write('f1-c', new Blob([new Uint8Array(10)]));
  assert.deepEqual(await copies().save(files, folder), { ...none, failed: 1 });
  assert.equal(drive.copies.length, 0);
});

test('a full Drive, missing file access and ended access each stop the save and say why', async () => {
  const full = await setup([10, 10]);
  full.drive.quotaFull = true;
  assert.equal((await full.copies().save(full.files, folder))!.stopped, 'full');
  assert.equal(full.drive.sessionsStarted, 1);
  const denied = await setup([10]);
  denied.drive.missingFileAccess = true;
  assert.equal((await denied.copies().save(denied.files, folder))!.stopped, 'not-allowed');
  const ended = await setup([10]);
  ended.options.connect = async () => null;
  assert.equal((await ended.copies().save(ended.files, folder))!.stopped, 'reconnect');
  ended.options.connect = async () => { throw new DriveTransportError(401); };
  assert.equal((await ended.copies().save(ended.files, folder))!.stopped, 'reconnect');
});

test('switching account during a save stops it, and nothing goes to the other account', async () => {
  const { drive, files, options, copies } = await setup([10, 10]);
  const other = new FakeDrive('account-b');
  let connects = 0;
  options.connect = async () => connects++ === 0 ? drive : other;
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 1, failed: 1, stopped: 'reconnect' });
  assert.equal(other.copies.length, 0);
});

test('disconnecting partway through a file stops before its next piece', async () => {
  const { drive, files, allowed, copies } = await setup([20 * MiB]);
  const upload = drive.uploadPiece.bind(drive);
  drive.uploadPiece = async (...piece) => { allowed.account = null; return upload(...piece); };
  assert.deepEqual(await copies().save(files, folder), { ...none, failed: 1, stopped: 'reconnect' });
  assert.equal(drive.pieces, 1);
});

test('moving to mobile data stops a save that wasn’t agreed for it, and not one that was', async () => {
  const { files, allowed, options, copies } = await setup([10, 10]);
  options.ensure = async () => { allowed.reason = 'mobile-data'; return { outcome: 'ok' }; };
  assert.equal((await copies().save(files, folder))!.stopped, 'mobile-data');
  assert.equal((await copies().save(files, folder, true))!.stopped, null);
});

test('Cancel ends the save at once, even while a file is still being brought to this device', async () => {
  const { files, job, options, copies } = await setup([10]);
  options.ensure = () => { queueMicrotask(() => job.cancel()); return new Promise(() => {}); };
  assert.equal((await copies().save(files, folder))!.stopped, 'cancelled');
  assert.equal(job.busy(), false);
});

test('a request that fails because of Cancel reads as cancelled, and the progress goes straight away', async () => {
  const { drive, files, job, copies } = await setup([10]);
  drive.uploadPiece = async () => { job.cancel(); assert.equal(job.progress(), null); throw new DriveTransportError(0); };
  const result = (await copies().save(files, folder))!;
  assert.equal(result.stopped, 'cancelled');
  assert.equal(saveMessage(result, null), null);
});

test('Cancel stops before the next piece and keeps what was saved', async () => {
  const { drive, files, job, copies } = await setup([10, 20 * MiB]);
  const upload = drive.uploadPiece.bind(drive);
  drive.uploadPiece = async (session, piece, start, total) => { if (total > 10) job.cancel(); return upload(session, piece, start, total); };
  const result = (await copies().save(files, folder))!;
  assert.equal(result.stopped, 'cancelled');
  assert.equal(result.saved, 1);
  assert.equal(drive.pieces, 2);
  assert.equal(job.progress(), null);
});

test('progress counts the files, and a second job is refused while one runs', async () => {
  const { files, job, options, copies } = await setup([10, 10]);
  const seen: string[] = [];
  job.subscribe(() => { const now = job.progress(); seen.push(now ? `${now.current}/${now.total}` : 'none'); });
  let second: unknown;
  options.ensure = async () => { second ??= await copies().save(files, folder); return { outcome: 'ok' }; };
  await copies().save(files, folder);
  assert.equal(second, null);
  assert.deepEqual([...new Set(seen.filter(step => step !== 'none'))], ['1/2', '2/2']);
  assert.equal(seen.at(-1), 'none');
});

test('the result reads as one plain message', () => {
  const said = (more: object, name: string | null = null) => saveMessage({ ...none, ...more } as Parameters<typeof saveMessage>[0], name)?.message;
  assert.equal(said({ saved: 1 }, 'Brief.pdf'), 'Saved Brief.pdf to Google Drive.');
  assert.equal(said({ already: 1 }, 'Brief.pdf'), 'Brief.pdf is already in Google Drive.');
  assert.equal(said({ saved: 1 }), 'Saved 1 file to Google Drive.');
  assert.equal(said({ saved: 7, already: 5 }), 'Saved 7 files to Google Drive. 5 were already there.');
  assert.equal(said({ saved: 7, already: 1 }), 'Saved 7 files to Google Drive. 1 was already there.');
  assert.equal(said({ already: 3 }), 'These files are already in Google Drive.');
  assert.equal(said({ saved: 2, failed: 2 }), 'Couldn’t save 2 files to Google Drive. Try again.');
  assert.equal(said({ failed: 3, stopped: 'full' }), 'Your Google Drive is full.');
  assert.equal(said({ failed: 3, stopped: 'reconnect' }), 'Reconnect Google in Account to use Google Drive.');
  assert.match(said({ failed: 3, stopped: 'not-allowed' })!, /Drive file access/);
  assert.equal(said({ saved: 1, failed: 1, stopped: 'cancelled' }), undefined);
});

test('an upload Drive stored wrongly is taken back, so the next save sends the file again', async () => {
  const { drive, files, copies } = await setup([10]);
  const upload = drive.uploadPiece.bind(drive);
  drive.uploadPiece = async (...piece) => {
    const step = await upload(...piece);
    return step.status === 'done' ? { ...step, stored: { ...step.stored, sha256: 'b'.repeat(64) } } : step;
  };
  assert.deepEqual(await copies().save(files, folder), { ...none, failed: 1 });
  assert.equal(drive.savedCopies().length, 0);
  drive.uploadPiece = upload;
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 1 });
});

test('a file this device has no room to download first is explained, and the others are saved', async () => {
  const { files, options, copies } = await setup([10, 10]);
  options.ensure = async file => ({ outcome: file.attachment.id === 'f1' ? 'full' : 'ok' });
  const result = (await copies().save(files, folder))!;
  assert.equal(result.saved, 1);
  assert.equal(saveMessage(result, null)!.message, 'Couldn’t save f1.pdf to Google Drive. There isn’t enough space on this device to download it first.');
});

test('an annotated PDF is saved with its marks, and again only once they change', async () => {
  const { drive, files, copies, annotations, stored } = await setup([10]);
  annotations.set('f1', [samples.pen]);
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 1 });
  assert.deepEqual(await copies().save(files, folder), { ...none, already: 1 });
  annotations.set('f1', [{ ...samples.pen, color: '#123456' }]);
  assert.deepEqual(await copies().save(files, folder), { ...none, saved: 1 });
  const saved = drive.savedCopies();
  assert.deepEqual(saved.map(copy => copy.name), ['f1 (annotated 2027-01-12).pdf', 'f1 (annotated 2027-01-12).pdf']);
  assert.ok(saved.every(copy => drive.contentFiles.get(copy.fileId)!.bytes.every(byte => byte === 9)), 'the marked copy went up, not the original');
  assert.deepEqual(await stored(), ['f1-c']);
});

test('a PDF whose annotations are all removed is saved as the original, once', async () => {
  const { drive, files, copies, annotations } = await setup([10]);
  await copies().save(files, folder);
  annotations.set('f1', [samples.pen]);
  await copies().save(files, folder);
  annotations.delete('f1');
  assert.deepEqual(await copies().save(files, folder), { ...none, already: 1 });
  assert.deepEqual(drive.savedCopies().map(copy => copy.name), ['f1.pdf', 'f1 (annotated 2027-01-12).pdf']);
});

test('a PDF whose marked copy can’t be made is explained, never replaced by the original', async () => {
  const { drive, files, copies, annotations, drawn } = await setup([10, 10]);
  annotations.set('f1', [samples.pen]);
  drawn.make = async () => ({ outcome: 'password' });
  const locked = (await copies().save(files, folder))!;
  assert.deepEqual([locked.saved, locked.failed], [1, 1]);
  assert.deepEqual(drive.savedCopies().map(copy => copy.name), ['f2.pdf']);
  assert.match(saveMessage(locked, null)!.message, /password/);
  drawn.make = async () => ({ outcome: 'no-picture' });
  assert.match(saveMessage((await copies().save(files, folder))!, null)!.message, /picture/);
  drawn.make = async () => ({ outcome: 'failed' });
  assert.match(saveMessage((await copies().save(files, folder))!, null)!.message, /annotations couldn’t be made/);
});

test('nothing temporary is left when a marked copy is cancelled, cut off or doesn’t fit', async () => {
  const cancelled = await setup([10]);
  cancelled.annotations.set('f1', [samples.pen]);
  cancelled.drive.uploadPiece = async () => { cancelled.job.cancel(); throw new DriveTransportError(0); };
  assert.equal((await cancelled.copies().save(cancelled.files, folder))!.stopped, 'cancelled');
  assert.deepEqual(await cancelled.stored(), ['f1-c']);

  const drawing = await setup([10]);
  drawing.annotations.set('f1', [samples.pen]);
  drawing.drawn.make = () => { queueMicrotask(() => drawing.job.cancel()); return new Promise(() => {}); };
  assert.equal((await drawing.copies().save(drawing.files, folder))!.stopped, 'cancelled');
  assert.deepEqual(await drawing.stored(), ['f1-c']);

  const full = await setup([10]);
  full.annotations.set('f1', [samples.pen]);
  const write = full.contents.write.bind(full.contents);
  full.contents.write = async (ref, blob) => { await write(ref, blob); throw new StorageFullError(); };
  const result = (await full.copies().save(full.files, folder))!;
  assert.match(saveMessage(result, null)!.message, /enough space on this device/);
  assert.deepEqual(await full.stored(), ['f1-c']);
});

test('files that need something done about them are named', async () => {
  const { files, copies, annotations, drawn } = await setup([10, 10, 10, 10]);
  drawn.make = async () => ({ outcome: 'password' });
  const message = async () => saveMessage((await copies().save(files, folder))!, null)!.message;
  annotations.set('f1', [samples.pen]);
  assert.match(await message(), /^Couldn’t save f1\.pdf to Google Drive\. It’s protected/);
  annotations.set('f2', [samples.pen]).set('f3', [samples.pen]);
  assert.match(await message(), /^Couldn’t save f1\.pdf, f2\.pdf and 1 more to Google Drive\. They’re protected/);
});

test('a reason is given only when every failed file shares it', async () => {
  const { drive, files, options, copies, annotations, drawn } = await setup([10, 10]);
  annotations.set('f1', [samples.pen]);
  drawn.make = async () => ({ outcome: 'password' });
  options.ensure = async file => ({ outcome: file.attachment.id === 'f2' ? 'not-uploaded' : 'ok' });
  const message = async () => saveMessage((await copies().save(files, folder))!, null)!.message;
  assert.equal(await message(), 'Couldn’t save 2 files to Google Drive. Try again.');
  options.ensure = async file => { if (file.attachment.id === 'f2') drive.offline = true; return { outcome: 'ok' }; };
  assert.equal(await message(), 'Couldn’t save 2 files to Google Drive. Try again.');
});
