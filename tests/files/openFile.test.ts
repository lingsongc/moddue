import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import type { OpenResult } from '../../src/shared/features/files/openFile';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const world = { connection: 'cellular', downloads: 0, download: { status: 'done' } as { status: string }, opened: [] as string[], cleared: false, mimeType: 'application/pdf' };
Object.assign(globalThis, { openWorld: world });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => true, convertFileSrc: path => path };');
  if (url.includes('@capacitor/network')) return mock('export const Network = { getStatus: async () => ({ connected: globalThis.openWorld.connection !== "none", connectionType: globalThis.openWorld.connection }) };');
  if (url.includes('@capacitor-community/file-opener')) return mock('export const FileOpener = { open: async ({ filePath }) => { globalThis.openWorld.opened.push(filePath); } };');
  if (url.endsWith('/downloadStore.ts')) return mock('export const fileDownloads = { download: async () => { globalThis.openWorld.downloads++; globalThis.openWorld.cleared = false; return globalThis.openWorld.download; } };');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = { contents: async () => globalThis.openWorld.cleared ? { status: "missing" } : ({ status: "ok", mimeType: globalThis.openWorld.mimeType, source: { kind: "path", uri: "file:///notes.pdf" } }) };');
  return nextLoad(url, context);
} });
const { createFileOpener, openElsewhere, openFile } = await import('../../src/shared/features/files/openFile');
const { setTransferPreference } = await import('../../src/shared/shell/devicePreferences');
hook.deregister();

const remote: ListedFile = {
  attachment: { schemaVersion: 1, id: 'f1', appDataId: 'data', moduleId: null, filename: 'Notes.pdf',
    mimeType: 'application/pdf', byteSize: 697467,
    sha256: 'a'.repeat(64), contentRef: 'c1', createdAt: '2026-12-18T00:00:00Z', folderId: null, embedded: false },
  onDevice: false, createdAt: 1, transfer: { kind: 'none' }, availableOffline: null,
};

test('on mobile data under Wi‑Fi only, opening a file that is not here asks first and downloads only once agreed', async () => {
  world.connection = 'cellular';
  world.downloads = 0;
  assert.deepEqual(await openFile(remote), { outcome: 'confirm', size: 697467 });
  assert.equal(world.downloads, 0);
  assert.deepEqual(await openFile(remote, { confirmed: true }), { outcome: 'view' });
  assert.equal(world.downloads, 1);
  assert.deepEqual(world.opened, []);
});

test('with Any connection or on Wi‑Fi the file downloads without asking, and offline says so', async () => {
  setTransferPreference('any');
  world.downloads = 0;
  assert.deepEqual(await openFile(remote), { outcome: 'view' });
  setTransferPreference('wifi');
  world.connection = 'wifi';
  assert.deepEqual(await openFile(remote), { outcome: 'view' });
  assert.equal(world.downloads, 2);
  world.connection = 'none';
  assert.deepEqual(await openFile(remote), { outcome: 'offline' });
  assert.equal(world.downloads, 2);
});

test('a download that cannot finish explains why instead of opening', async () => {
  world.connection = 'wifi';
  world.download = { status: 'not-uploaded' };
  assert.deepEqual(await openFile(remote), { outcome: 'not-uploaded' });
  world.download = { status: 'damaged' };
  assert.deepEqual(await openFile(remote), { outcome: 'bad-download' });
  world.download = { status: 'done' };
});

test('a file cleared from this device since it was listed is downloaded again', async () => {
  world.connection = 'wifi';
  world.downloads = 0;
  world.cleared = true;
  assert.deepEqual(await openFile({ ...remote, onDevice: true }), { outcome: 'view' });
  assert.equal(world.downloads, 1);
});

test('a file missing from this device that Drive can’t give back reads as not here yet', async () => {
  world.cleared = true;
  world.download = { status: 'not-connected' };
  Object.defineProperty(world, 'cleared', { configurable: true, get: () => true, set() {} });
  assert.deepEqual(await openFile({ ...remote, onDevice: true }), { outcome: 'missing' });
  Object.defineProperty(world, 'cleared', { configurable: true, writable: true, value: false });
  world.download = { status: 'done' };
});

test('a file still downloading never appears once another was opened or the page was left', async () => {
  const waiting: ((result: OpenResult) => void)[] = [];
  const shown: string[] = [];
  let released = 0;
  const image = (): OpenResult => ({ outcome: 'preview', src: 'blob:image', release() { released += 1; } });
  const opener = createFileOpener((_, { outcome }) => { shown.push(outcome); }, () => new Promise(resolve => { waiting.push(resolve); }));
  const slow = opener.open(remote);
  const quick = opener.open(remote);
  waiting[1]({ outcome: 'view' });
  waiting[0](image());
  await Promise.all([slow, quick]);
  assert.deepEqual([shown, released], [['view'], 1]);
  const late = opener.open(remote);
  opener.leave();
  waiting[2](image());
  await late;
  assert.deepEqual([shown, released], [['view'], 2]);
});

test('an image is released once, when its preview closes or its page is left', async () => {
  let released = 0;
  const opener = createFileOpener(() => {}, async () => ({ outcome: 'preview', src: 'blob:image', release() { released += 1; } }));
  await opener.open(remote);
  opener.closePreview();
  opener.leave();
  assert.equal(released, 1);
  await opener.open(remote);
  opener.leave();
  assert.equal(released, 2);
});

test('an image opens its preview, not the PDF viewer', async () => {
  world.connection = 'wifi';
  world.mimeType = 'image/png';
  const result = await openFile({ ...remote, attachment: { ...remote.attachment, mimeType: 'image/png' } });
  assert.equal(result.outcome, 'preview');
  world.mimeType = 'application/pdf';
});

test('on Android a PDF can still be opened in another app, and one that can’t be downloaded says why', async () => {
  world.connection = 'wifi';
  assert.deepEqual(await openElsewhere(remote), { outcome: 'opened' });
  assert.deepEqual(world.opened, ['file:///notes.pdf']);
  world.connection = 'none';
  assert.deepEqual(await openElsewhere(remote), { outcome: 'offline' });
  assert.equal(world.opened.length, 1);
});
