import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import type { ListedFile } from '../../src/shared/features/files/data-access/attachmentRepository';

const world = { status: 'ok', tab: null as { location: { href: string }; closed: boolean; close(): void } | null, blocked: false, saved: [] as string[], waited: false };
Object.assign(globalThis, { webWorld: world,
  window: { open: () => {
    assert.equal(world.waited, false, 'the tab opens before anything is waited for');
    if (world.blocked) return null;
    world.tab = { location: { href: '' }, closed: false, close() { this.closed = true; } };
    return world.tab;
  } },
  document: { createElement: () => ({ href: '', download: '', click() { world.saved.push(this.download); } }) } });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => false };');
  if (url.includes('@capacitor-community/file-opener')) return mock('export const FileOpener = {};');
  if (url.endsWith('/connection.ts')) return mock('export const connectionType = async () => "wifi"; export const transferAllowed = () => "allowed";');
  if (url.endsWith('/devicePreferences.ts')) return mock('export const transferPreference = () => "any";');
  if (url.endsWith('/downloadStore.ts')) return mock('export const fileDownloads = {};');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = { contents: async () => { globalThis.webWorld.waited = true; return globalThis.webWorld.status === "ok" ? { status: "ok", mimeType: "application/pdf", source: { kind: "blob", blob: new Blob(["pdf"]) } } : { status: globalThis.webWorld.status }; } };');
  return nextLoad(url, context);
} });
const { openElsewhere } = await import('../../src/shared/features/files/openFile');
hook.deregister();
const file = { attachment: { id: 'f1', filename: 'Notes.pdf', mimeType: 'application/pdf' }, onDevice: true } as ListedFile;
const open = async () => { world.waited = false; return (await openElsewhere(file)).outcome; };

test('a PDF opens in a tab made during the press, and downloads when the browser blocks the tab', { timeout: 5000 }, async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await open(), 'opened');
  assert.match(world.tab!.location.href, /^blob:/);
  world.blocked = true;
  assert.equal(await open(), 'opened');
  assert.deepEqual(world.saved, ['Notes.pdf']);
});

test('a PDF that can’t be opened closes the empty tab', async () => {
  world.blocked = false;
  world.status = 'damaged';
  assert.equal(await open(), 'damaged');
  assert.equal(world.tab!.closed, true);
});
