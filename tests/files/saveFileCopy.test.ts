import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { registerHooks } from 'node:module';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const world = { native: false, connection: 'wifi', downloads: 0, clicked: [] as string[], steps: [] as string[], shared: [] as string[],
  shareError: null as Error | null, copy: { outcome: 'ok', bytes: new Uint8Array([1, 2, 3]) } as object, asked: [] as unknown[], onWrite: () => {}, blobs: [] as Blob[] };
Object.assign(globalThis, { saveWorld: world });
Object.assign(globalThis, { document: { createElement: () => ({ set href(_: string) {}, download: '', click() { (globalThis as any).saveWorld.clicked.push(this.download); } }) } });
URL.createObjectURL = blob => { world.blobs.push(blob as Blob); return 'blob:copy'; };
URL.revokeObjectURL = () => {};
// A download's address is released a minute later, which the test run would otherwise wait for.
mock.timers.enable({ apis: ['setTimeout'] });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => globalThis.saveWorld.native, convertFileSrc: path => path };');
  if (url.includes('@capacitor/network')) return mock('export const Network = { getStatus: async () => ({ connected: globalThis.saveWorld.connection !== "none", connectionType: globalThis.saveWorld.connection }) };');
  if (url.includes('@capacitor-community/file-opener')) return mock('export const FileOpener = { open: async () => {} };');
  if (url.includes('@capacitor/filesystem')) return mock(`export const Directory = { Cache: 'CACHE' };
    export const Filesystem = {
      writeFile: async ({ path, directory, data }) => { globalThis.saveWorld.steps.push('write ' + directory + ':' + path + ' ' + data); globalThis.saveWorld.onWrite(); },
      getUri: async ({ path }) => ({ uri: 'cache://' + path }),
      rmdir: async ({ path }) => { globalThis.saveWorld.steps.push('empty ' + path); },
      mkdir: async ({ path, recursive }) => { globalThis.saveWorld.steps.push('make ' + path + (recursive ? ' recursively' : '')); },
      copy: async ({ from, to, toDirectory }) => { globalThis.saveWorld.steps.push('copy ' + from + ' to ' + toDirectory + ':' + to); return { uri: 'cache://' + to }; },
    };`);
  if (url.includes('@capacitor/share')) return mock(`export const Share = { share: async ({ files }) => {
    if (globalThis.saveWorld.shareError) throw globalThis.saveWorld.shareError; globalThis.saveWorld.shared.push(...files); } };`);
  if (url.endsWith('/annotatedPdf.ts')) return mock('export const annotatedPdf = async (id, source, options) => { globalThis.saveWorld.asked.push([id, options]); return globalThis.saveWorld.copy; };');
  if (url.endsWith('/downloadStore.ts')) return mock('export const fileDownloads = { download: async () => { globalThis.saveWorld.downloads++; return { status: "done" }; } };');
  if (url.endsWith('/attachmentStore.ts')) return mock(`export const attachmentRepository = { contents: async () => globalThis.saveWorld.native
    ? { status: "ok", mimeType: "application/pdf", source: { kind: "path", uri: "file:///data/c1" } }
    : { status: "ok", mimeType: "application/pdf", source: { kind: "blob", blob: new Blob(["pdf"]) } } };`);
  return nextLoad(url, context);
} });
const { saveFileCopy } = await import('../../src/shared/features/files/saveFileCopy');
const { setTransferPreference } = await import('../../src/shared/shell/devicePreferences');
await import('../../src/shared/features/pdf/annotatedPdf');
hook.deregister();

const file = (filename: string, onDevice: boolean): ListedFile => ({
  attachment: { schemaVersion: 1, id: 'f1', appDataId: 'data', moduleId: null, filename,
    mimeType: 'application/pdf', byteSize: 697467,
    sha256: 'a'.repeat(64), contentRef: 'c1', createdAt: '2026-12-18T00:00:00Z', folderId: null, embedded: false },
  onDevice, createdAt: 1, transfer: { kind: 'none' }, availableOffline: null, links: 0, annotated: true,
});

test('on the web a file on this device downloads under its own name', async () => {
  world.native = false;
  world.clicked = [];
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true)), { outcome: 'saved' });
  assert.deepEqual(world.clicked, ['Notes.pdf']);
});

test('a file not on this device is downloaded from Drive first, asking on mobile data', async () => {
  world.native = true;
  setTransferPreference('wifi');
  world.connection = 'cellular';
  world.downloads = 0;
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', false)), { outcome: 'confirm', size: 697467 });
  assert.equal(world.downloads, 0);
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', false), { confirmed: true }), { outcome: 'saved' });
  assert.equal(world.downloads, 1);
  world.connection = 'none';
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', false)), { outcome: 'offline' });
});

test('on Android the copy goes through the share sheet from the cache', async () => {
  world.native = true;
  world.steps = [];
  world.shared = [];
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true)), { outcome: 'saved' });
  assert.deepEqual(world.steps, ['empty shared', 'make shared recursively', 'copy file:///data/c1 to CACHE:shared/Notes.pdf']);
  assert.deepEqual(world.shared, ['cache://shared/Notes.pdf']);
});

test('dismissing the share sheet is not an error', async () => {
  world.native = true;
  world.shareError = new Error('Share canceled');
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true)), { outcome: 'saved' });
  world.shareError = new Error('No app can handle this');
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true)), { outcome: 'failed' });
  world.shareError = null;
});

test('a name a path can’t hold is still shared', async () => {
  world.native = true;
  world.shared = [];
  await saveFileCopy(file('Week 1/2 notes.pdf', true));
  assert.deepEqual(world.shared, ['cache://shared/Week 1-2 notes.pdf']);
});

test('a name that is only dots is shared under a plain name instead', async () => {
  world.native = true;
  world.shared = [];
  await saveFileCopy(file('..', true));
  assert.deepEqual(world.shared, ['cache://shared/file']);
});

test('a chosen copy with annotations is what gets downloaded', async () => {
  world.native = false;
  world.clicked = []; world.asked = []; world.blobs = [];
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn', password: 'open' }), { outcome: 'saved' });
  assert.deepEqual([world.clicked, world.asked], [['Notes.pdf'], [['f1', { form: 'drawn', password: 'open', confirmed: false }]]]);
  assert.deepEqual([world.blobs[0].size, world.blobs[0].type], [3, 'application/pdf']);
});

test('on Android a copy with annotations is written only to the share folder', async () => {
  world.native = true;
  world.steps = []; world.shared = [];
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'editable' }), { outcome: 'saved' });
  assert.deepEqual(world.steps, ['empty shared', 'make shared recursively', 'write CACHE:shared/Notes.pdf AQID']);
  assert.deepEqual(world.shared, ['cache://shared/Notes.pdf']);
});

test('cancelling while Android writes the copy shares nothing', async () => {
  world.native = true;
  world.shared = [];
  const cancelled = new AbortController();
  world.onWrite = () => cancelled.abort();
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn', signal: cancelled.signal }), { outcome: 'cancelled' });
  world.onWrite = () => {};
  assert.deepEqual(world.shared, []);
});

test('the original is never handed over in place of a copy that couldn’t be made', async () => {
  world.native = false;
  world.clicked = [];
  world.copy = { outcome: 'password' };
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn' }), { outcome: 'copy-locked' });
  world.copy = { outcome: 'failed' };
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn' }), { outcome: 'copy-failed' });
  world.copy = { outcome: 'no-picture' };
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn' }), { outcome: 'copy-no-picture' });
  // Its pictures would come over mobile data.
  world.copy = { outcome: 'confirm', size: 5 };
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn' }), { outcome: 'confirm', size: 5 });
  assert.deepEqual(world.clicked, []);
});

test('a PDF whose annotations are all gone downloads as it is', async () => {
  world.clicked = []; world.blobs = [];
  world.copy = { outcome: 'unannotated' };
  assert.deepEqual(await saveFileCopy(file('Notes.pdf', true), { form: 'drawn' }), { outcome: 'saved' });
  assert.equal(await world.blobs[0].text(), 'pdf');
});
