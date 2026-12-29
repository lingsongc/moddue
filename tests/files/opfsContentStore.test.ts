import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOpfsContentStore } from '../../src/shared/features/files/data-access/opfsContentStore';
import type { OpfsWriteRequest, OpfsWriteResult } from '../../src/shared/features/files/data-access/opfsWriter.worker';

class FakeWorker {
  static started: FakeWorker[] = [];
  static broken = false;
  onmessage: ((event: { data: OpfsWriteResult }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  constructor() { FakeWorker.started.push(this); }
  postMessage({ id }: OpfsWriteRequest) {
    const broken = FakeWorker.broken;
    setTimeout(() => { if (broken) this.onerror?.(); else this.onmessage?.({ data: { id, outcome: 'written' } }); });
  }
  terminate() {}
}

test('every write fails when the writer breaks, and the next write works again', async () => {
  Object.assign(globalThis, { Worker: FakeWorker });
  const store = createOpfsContentStore();
  FakeWorker.broken = true;
  const results = await Promise.allSettled([store.write('a', new Blob(['a'])), store.append('b', new Blob(['b']))]);
  assert.deepEqual(results.map(result => result.status), ['rejected', 'rejected']);
  FakeWorker.broken = false;
  await store.write('a', new Blob(['a']));
  assert.equal(FakeWorker.started.length, 2);
});

test('the writer replies with a failure when the storage folder can’t be opened', async () => {
  const replies: OpfsWriteResult[] = [];
  const scope = { onmessage: null as ((event: { data: OpfsWriteRequest }) => Promise<void>) | null, postMessage: (reply: OpfsWriteResult) => { replies.push(reply); } };
  Object.assign(globalThis, { self: scope });
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => { throw new Error('storage is blocked'); } } });
  await import('../../src/shared/features/files/data-access/opfsWriter.worker');
  await scope.onmessage!({ data: { id: 7, folder: 'attachments', contentRef: 'a', contents: new Blob(['a']), mode: 'replace' } });
  assert.deepEqual(replies, [{ id: 7, outcome: 'failed', message: 'storage is blocked' }]);
});
