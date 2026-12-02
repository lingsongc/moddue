import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { openWebDriver } from '../../src/data/sqlite/drivers/webDriver';

type Request = { id: number; type: string; sql?: string };
type Reply = { result?: unknown; error?: { name: string; message: string; code?: number } };

// Installs a fake global Worker that reports ready and answers each request through respond().
function installFakeWorker(context: TestContext, respond: (request: Request) => Reply) {
  const requests: Request[] = [];
  class FakeWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminated = false;
    constructor() {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } }));
    }
    postMessage(request: Request): void {
      requests.push(request);
      const reply = respond(request);
      queueMicrotask(() => this.onmessage?.({ data: { id: request.id, ...reply } }));
    }
    terminate(): void { this.terminated = true; }
  }
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker });
  context.after(() => {
    if (prior) Object.defineProperty(globalThis, 'Worker', prior);
    else Reflect.deleteProperty(globalThis, 'Worker');
  });
  return requests;
}

const busy = { name: 'SQLite3Error', message: 'SQLITE_BUSY: database is locked', code: 5 };

test('BEGIN retries while another tab holds the write lock, then succeeds', async (context) => {
  let beginAttempts = 0;
  const requests = installFakeWorker(context, (request) => {
    if (request.sql !== 'BEGIN IMMEDIATE') return { result: null };
    beginAttempts += 1;
    return beginAttempts <= 2 ? { error: busy } : { result: null };
  });

  const driver = await openWebDriver('busy-retry-test');
  await driver.execute('BEGIN IMMEDIATE');
  await driver.close();

  assert.equal(beginAttempts, 3, 'two busy replies are retried before the third attempt succeeds');
  assert.equal(requests.at(-1)?.type, 'close');
});

test('a non-busy BEGIN failure and a busy failure on other SQL are not retried', async (context) => {
  const requests = installFakeWorker(context, (request) => {
    if (request.sql === 'BEGIN IMMEDIATE') return { error: { name: 'SQLite3Error', message: 'disk I/O error', code: 10 } };
    if (request.sql?.startsWith('INSERT')) return { error: busy };
    return { result: null };
  });

  const driver = await openWebDriver('no-retry-test');
  await assert.rejects(driver.execute('BEGIN IMMEDIATE'), /disk I\/O error/);
  await assert.rejects(driver.execute('INSERT INTO tasks (id) VALUES (?)', ['x']), /SQLITE_BUSY/);
  await driver.close();

  assert.deepEqual(requests.map(request => request.sql ?? request.type), ['BEGIN IMMEDIATE', 'INSERT INTO tasks (id) VALUES (?)', 'close']);
});
