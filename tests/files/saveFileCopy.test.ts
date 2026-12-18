import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const saved = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); },
} });
const world = { native: false, connection: 'wifi', downloads: 0, clicked: [] as string[], steps: [] as string[], shared: [] as string[],
  shareError: null as Error | null };
Object.assign(globalThis, { saveWorld: world });
Object.assign(globalThis, { document: { createElement: () => ({ set href(_: string) {}, download: '', click() { (globalThis as any).saveWorld.clicked.push(this.download); } }) } });
URL.createObjectURL = () => 'blob:copy';
URL.revokeObjectURL = () => {};
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => globalThis.saveWorld.native, convertFileSrc: path => path };');
  if (url.includes('@capacitor/network')) return mock('export const Network = { getStatus: async () => ({ connected: globalThis.saveWorld.connection !== "none", connectionType: globalThis.saveWorld.connection }) };');
  if (url.includes('@capacitor-community/file-opener')) return mock('export const FileOpener = { open: async () => {} };');
  if (url.includes('@capacitor/filesystem')) return mock(`export const Directory = { Cache: 'CACHE' };
    export const Filesystem = {
      rmdir: async ({ path }) => { globalThis.saveWorld.steps.push('empty ' + path); },
      mkdir: async ({ path, recursive }) => { globalThis.saveWorld.steps.push('make ' + path + (recursive ? ' recursively' : '')); },
      copy: async ({ from, to, toDirectory }) => { globalThis.saveWorld.steps.push('copy ' + from + ' to ' + toDirectory + ':' + to); return { uri: 'cache://' + to }; },
    };`);
  if (url.includes('@capacitor/share')) return mock(`export const Share = { share: async ({ files }) => {
    if (globalThis.saveWorld.shareError) throw globalThis.saveWorld.shareError; globalThis.saveWorld.shared.push(...files); } };`);
  if (url.endsWith('/downloadStore.ts')) return mock('export const fileDownloads = { download: async () => { globalThis.saveWorld.downloads++; return { status: "done" }; } };');
  if (url.endsWith('/attachmentStore.ts')) return mock(`export const attachmentRepository = { contents: async () => globalThis.saveWorld.native
    ? { status: "ok", mimeType: "application/pdf", source: { kind: "path", uri: "file:///data/c1" } }
    : { status: "ok", mimeType: "application/pdf", source: { kind: "blob", blob: new Blob(["pdf"]) } } };`);
  return nextLoad(url, context);
} });
const { saveFileCopy } = await import('../../src/shared/features/files/saveFileCopy');
const { setTransferPreference } = await import('../../src/shared/shell/devicePreferences');
hook.deregister();

const file = (filename: string, onDevice: boolean): ListedFile => ({
  attachment: { schemaVersion: 1, id: 'f1', appDataId: 'data', moduleId: null, filename },
  version: { schemaVersion: 1, id: 'v1', appDataId: 'data', attachmentId: 'f1', mimeType: 'application/pdf', byteSize: 697467,
    contentHash: { algorithm: 'sha256', value: 'a'.repeat(64) }, contentRef: 'c1', createdAt: '2026-12-18T00:00:00Z' },
  onDevice, createdAt: 1, transfer: { kind: 'none' }, availableOffline: null, links: 0,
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
