import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrivePickerError } from '../../src/shared/features/files/drivePicker';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';
import { createDriveActions, type TransferRequest } from '../../src/shared/features/files/transfers/driveActions';
import { createDriveJob } from '../../src/shared/features/files/transfers/driveJob';

const picked = (name: string, size = 10) => ({ id: name, name, mimeType: 'application/pdf', size, sha256: null });
const file = (byteSize: number) => ({ attachment: { filename: 'A.pdf', byteSize } }) as unknown as ListedFile;
const folder = { moduleId: 'm1', folderId: 'w3', moduleName: () => 'CS2040S', foldersOf: () => [] };
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

function setup() {
  const job = createDriveJob();
  const said: string[] = [];
  const asked: TransferRequest[] = [];
  const calls: unknown[][] = [];
  const needed: string[] = [];
  const state = { linked: true, fileAccess: undefined as boolean | undefined, refused: false, allowed: 'yes' as 'yes' | 'ask' | 'offline', agree: true, online: true, otherTab: false, pick: async () => ['A.pdf'] };
  const actions = createDriveActions({ job,
    grant: () => state.linked ? { accessToken: 't', expiresAt: 0, account: { sub: 's', email: 'a@x.com' }, fileAccess: state.fileAccess } : null,
    online: () => state.online,
    oneTab: async work => state.otherTab ? null : work(),
    allowance: async () => state.allowed,
    picker: { pick: () => { calls.push(['pick']); return state.pick(); } },
    copies: { save: async (_run, files, _folder, confirmed) => { calls.push(['save', files.length, confirmed]); return state.refused ? { saved: 0, already: 0, failed: files.length, stopped: 'not-allowed' } : { saved: files.length, already: 0, failed: 0, stopped: null }; } },
    allowFiles: async () => ({ allowed: true }),
    imports: { check: async (_run, ids) => state.refused ? { files: [], refused: [], stopped: 'not-allowed' } : { files: ids.map(id => picked(id)), refused: [], stopped: null },
      run: async (_run, files, moduleId, confirmed) => { calls.push(['add', files.length, moduleId, confirmed]); return { added: files.length, refused: [], stopped: null }; } },
    say: message => { said.push(message.message); } });
  const ask = { transfer: async (request: TransferRequest) => { asked.push(request); return state.agree; },
    fileAccess: (action: string) => { needed.push(`${action}${job.busy() ? ' while busy' : ''}`); } };
  return { job, said, asked, needed, calls, state, save: (files: ListedFile[], name: string | null = null) => actions.save(files, name, folder, ask),
    add: () => actions.add(folder, ask) };
}

test('without usable access both say to reconnect and open nothing', async () => {
  const { state, said, calls, save, add } = setup();
  state.linked = false;
  await save([file(1)]);
  await add();
  assert.deepEqual(said, Array(2).fill('Reconnect Google in Account to use Google Drive.'));
  assert.deepEqual(calls, []);
});

test('the picker opens within the press, before anything is waited for', () => {
  const { calls, add } = setup();
  void add();
  assert.deepEqual(calls, [['pick']]);
});

test('mobile data is asked about once with the total size, and declining copies nothing', async () => {
  const { state, asked, calls, said, save, add } = setup();
  state.allowed = 'ask';
  await save([file(30), file(12)]);
  await add();
  assert.deepEqual(asked, [{ direction: 'up', name: null, size: 42 }, { direction: 'down', name: 'A.pdf', size: 10 }]);
  assert.deepEqual(calls, [['save', 2, true], ['pick'], ['add', 1, { moduleId: 'm1', folderId: 'w3' }, true]]);
  state.agree = false;
  calls.length = said.length = 0;
  await save([file(30)]);
  assert.deepEqual([calls, said], [[], []]);
});

test('nothing else can start while the picker is open, and that is said rather than dropped', async () => {
  const { state, job, calls, said, save, add } = setup();
  let choose!: (ids: string[]) => void;
  state.pick = () => new Promise(resolve => { choose = resolve; });
  const adding = add();
  assert.ok(job.busy());
  await save([file(1)]);
  assert.match(said[0], /still/);
  choose(['A.pdf', 'B.pdf']);
  await adding;
  assert.deepEqual(calls, [['pick'], ['add', 2, { moduleId: 'm1', folderId: 'w3' }, false]]);
  assert.equal(said[1], 'Added 2 files from Google Drive.');
});

test('Cancel while the picker is open frees the menus and ignores a later pick', async () => {
  const { state, job, calls, said, add } = setup();
  let choose!: (ids: string[]) => void;
  state.pick = () => new Promise(resolve => { choose = resolve; });
  const adding = add();
  job.cancel();
  await adding;
  assert.equal(job.busy(), false);
  choose(['A.pdf']);
  await settle();
  assert.deepEqual([calls, said], [[['pick']], []]);
});

test('a blocked window, a picker that failed and being offline are each explained', async () => {
  const { state, said, add } = setup();
  state.pick = async () => { throw new DrivePickerError('blocked'); };
  await add();
  state.pick = async () => { throw new DrivePickerError('failed'); };
  await add();
  state.online = false;
  await add();
  assert.match(said[0], /blocked the Google Drive window/);
  assert.equal(said[1], 'Couldn’t open Google Drive. Try again.');
  assert.match(said[2], /offline/);
});

test('offline without usable access says offline, since reconnecting can’t work yet', async () => {
  const { state, said, save, add } = setup();
  state.linked = state.online = false;
  await save([file(1)]);
  await add();
  assert.deepEqual(said, Array(2).fill('You’re offline. Connect to use Google Drive.'));
});

test('a save already running in another tab isn’t repeated here', async () => {
  const { state, calls, said, save } = setup();
  state.otherTab = true;
  await save([file(1)]);
  assert.deepEqual(calls, []);
  assert.match(said[0], /another tab/);
});

test('without file access both ask for it before copying or opening the picker', async () => {
  const { state, calls, needed, said, save, add } = setup();
  state.fileAccess = false;
  await save([file(1)]);
  await add();
  assert.deepEqual([calls, said, needed], [[], [], ['save', 'add']]);
});

test('Drive refusing files asks for access once the job has ended, instead of only reporting it', async () => {
  const { state, needed, said, save, add } = setup();
  state.refused = true;
  await save([file(1)]);
  await add();
  assert.deepEqual([needed, said], [['save', 'add'], []]);
});
