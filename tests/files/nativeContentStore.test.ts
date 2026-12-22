import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { convertFileSrc: path => path };');
  if (url.includes('@capacitor/filesystem')) return mock('export const Directory = { Data: "DATA" }; export const Filesystem = { stat: async () => ({ uri: "http://localhost/file", size: 30 }) };');
  return nextLoad(url, context);
} });
const { createNativeContentStore } = await import('../../src/shared/features/files/data-access/nativeContentStore');
hook.deregister();

const stored = Uint8Array.from({ length: 30 }, (_, index) => index);
const bytes = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

async function pieces(reply: (start: number, end: number) => Response) {
  const original = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    const [, start, last] = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init?.headers).get('Range') ?? '')!;
    return reply(Number(start), Number(last) + 1);
  };
  try {
    const store = createNativeContentStore();
    return await Promise.all([[0, 8], [8, 16], [16, 24], [24, 30]].map(async ([start, end]) => bytes(await store.readRange('c1', start, end))));
  } finally {
    globalThis.fetch = original;
  }
}
const expected = [[0, 8], [8, 16], [16, 24], [24, 30]].map(([start, end]) => [...stored.slice(start, end)]);

test('a piece is right when Android answers from its start to the end of the file', async () => {
  assert.deepEqual(await pieces(start => new Response(stored.slice(start), { status: 206 })), expected);
});

test('a piece is right when the answer is exactly the range, or the whole file', async () => {
  assert.deepEqual(await pieces((start, end) => new Response(stored.slice(start, end), { status: 206 })), expected);
  assert.deepEqual(await pieces(() => new Response(stored, { status: 200 })), expected);
});
