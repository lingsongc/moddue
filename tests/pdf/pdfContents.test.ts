import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

const world = { files: [] as object[], ready: {} as object, fails: false };
Object.assign(globalThis, { pdfWorld: world });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = { listByIds: async () => { if (globalThis.pdfWorld.fails) throw new Error("closed"); return { files: globalThis.pdfWorld.files }; } };');
  if (url.endsWith('/openFile.ts')) return mock('export const openFileMessages = { offline: "Offline", failed: "Failed" }; export const fileGoneMessage = "Gone"; export const ensureContents = async (_, { confirmed }) => globalThis.pdfWorld.ready.outcome === "confirm" && confirmed ? { outcome: "ok", contents: { mimeType: "application/pdf" } } : globalThis.pdfWorld.ready;');
  return nextLoad(url, context);
} });
const { loadPdf } = await import('../../src/shared/features/pdf/usePdfContents');
hook.deregister();
const pdf = { attachment: { id: 'f1', filename: 'Notes.pdf', mimeType: 'application/pdf', byteSize: 5 } };

test('a PDF opened from its address asks before downloading on mobile data, then opens', async () => {
  world.files = [pdf];
  world.ready = { outcome: 'confirm', size: 5 };
  assert.deepEqual(await loadPdf('f1', false), { status: 'confirm', file: pdf });
  assert.equal((await loadPdf('f1', true)).status, 'ready');
});

test('a PDF that can’t be shown says why', async () => {
  world.files = [pdf];
  world.ready = { outcome: 'offline' };
  assert.deepEqual(await loadPdf('f1', false), { status: 'problem', file: pdf, message: 'Offline', canRetry: true });
  world.fails = true;
  assert.deepEqual(await loadPdf('f1', false), { status: 'problem', file: null, message: 'Failed', canRetry: true });
  world.fails = false;
});

test('an address for a deleted file, or for an image, opens nothing', async () => {
  world.files = [];
  assert.deepEqual(await loadPdf('f1', false), { status: 'problem', file: null, message: 'Gone', canRetry: true });
  const image = { attachment: { ...pdf.attachment, mimeType: 'image/png' } };
  world.files = [image];
  assert.deepEqual(await loadPdf('f1', false), { status: 'problem', file: image, message: 'This file isn’t a PDF.', canRetry: false });
});

test('a PDF the viewer downloaded counts as on this device, so it can then be opened elsewhere offline', async () => {
  world.files = [{ ...pdf, onDevice: false }];
  world.ready = { outcome: 'ok', contents: {} };
  const loaded = await loadPdf('f1', false);
  assert.equal(loaded.file?.onDevice, true);
});
