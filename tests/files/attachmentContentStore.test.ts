import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryContentStore, sha256Hex, StorageFullError } from '../../src/shared/features/files/data-access/attachmentContentStore';

const bytes = (blob: Blob | null) => blob ? blob.arrayBuffer().then(buffer => [...new Uint8Array(buffer)]) : null;

test('stored contents read back unchanged, and unknown contents are missing', async () => {
  const store = createMemoryContentStore();
  await store.write('a', new Blob([new Uint8Array([1, 2, 3])]));
  assert.deepEqual(await bytes(await store.read('a')), [1, 2, 3]);
  assert.equal(await store.size('a'), 3);
  assert.equal(await store.read('b'), null);
  assert.equal(await store.size('b'), null);
  assert.equal(await store.uri('a'), null);
});

test('removed contents are no longer listed, and removing twice is harmless', async () => {
  const store = createMemoryContentStore();
  await store.write('a', new Blob(['x']));
  await store.write('b', new Blob(['y']));
  await store.remove('a');
  await store.remove('a');
  assert.deepEqual((await store.list()).map(item => item.contentRef), ['b']);
});

test('a full store refuses the write and keeps nothing of it', async () => {
  const store = createMemoryContentStore({ capacity: 10 });
  await assert.rejects(store.write('a', new Blob([new Uint8Array(11)])), StorageFullError);
  assert.deepEqual(await store.list(), []);
});

test('contents are hashed with SHA-256 as lowercase hex', async () => {
  assert.equal(await sha256Hex(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('pieces added one after another read back as one file, in part or whole', async () => {
  const store = createMemoryContentStore();
  await store.append('a', new Blob([new Uint8Array([0, 1])]));
  await store.append('a', new Blob([new Uint8Array([2, 3, 4])]));
  await store.append('a', new Blob([new Uint8Array([5])]));
  assert.deepEqual(await bytes(await store.read('a')), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(await bytes(await store.readRange('a', 2, 5)), [2, 3, 4]);
  assert.equal(await store.digest('a'), await sha256Hex(new Blob([new Uint8Array([0, 1, 2, 3, 4, 5])])));
  assert.equal(await store.digest('missing'), null);
});

test('a piece that does not fit is refused and leaves what was stored before', async () => {
  const store = createMemoryContentStore({ capacity: 4 });
  await store.append('a', new Blob([new Uint8Array(3)]));
  await assert.rejects(store.append('a', new Blob([new Uint8Array(2)])), StorageFullError);
  assert.equal(await store.size('a'), 3);
});

test('a full store can say it was a download that did not fit', () => {
  assert.equal(new StorageFullError('download').message, 'There isn’t enough space on this device to download this file.');
  assert.equal(new StorageFullError().message, 'There isn’t enough space on this device to add this file.');
});
