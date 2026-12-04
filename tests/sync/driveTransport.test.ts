import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriveTransport, DriveTransportError } from '../../src/sync/drive/driveTransport';

const scope = { accountSub: 'account-a', appDataId: 'dataset-a', generation: 1 };

test('Drive adapter verifies identity and uses app-data scope and pre-generated IDs', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const responses = [
    { sub: 'account-a', email_verified: true }, { ids: ['file-1'] }, { id: 'file-1' },
    { files: [{ id: 'file-1', appProperties: { moddueTransport: 'task-snapshot-v1', appDataId: 'dataset-a', generation: '1' } }], nextPageToken: 'next' },
    { changes: [{ fileId: 'file-1', removed: true }], newStartPageToken: 'cursor-2' },
  ];
  const api = await createDriveTransport({ accessToken: 'secret-test-token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
    fetch: async (url, init) => {
      calls.push({ url: new URL(String(url)), init });
      return Response.json(responses.shift());
    },
  });
  assert.equal(await api.generateId(), 'file-1');
  await api.create('file-1', scope, '{"fixture":true}');
  assert.deepEqual(await api.list(scope), { files: ['file-1'], next: 'next' });
  assert.deepEqual(await api.changes('cursor-1'), { files: [{ id: 'file-1', removed: true }], next: null, cursor: 'cursor-2' });
  assert.equal(calls[1].url.searchParams.get('space'), 'appDataFolder');
  assert.match(String(calls[2].init?.body), /"id":"file-1"/);
  assert.match(String(calls[2].init?.body), /"parents":\["appDataFolder"\]/);
  assert.equal(calls[3].url.searchParams.get('spaces'), 'appDataFolder');
  assert.equal(calls[4].url.searchParams.get('spaces'), 'appDataFolder');
  assert.equal(calls[2].init?.credentials, 'omit');
});

test('identity mismatch prevents all Drive calls and expired/rejected access stays an error', async () => {
  let calls = 0;
  await assert.rejects(createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'other-account', {
    fetch: async () => { calls++; return Response.json({ sub: 'account-a', email_verified: true }); },
  }), /account/i);
  assert.equal(calls, 1);
  await assert.rejects(createDriveTransport({ accessToken: 'token', expiresAt: 0 }, 'account-a', {
    fetch: async () => { throw new Error('must not send'); },
  }), /expired/i);
  const api = await createDriveTransport({ accessToken: 'private-token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async url => String(url).includes('userinfo') ? Response.json({ sub: 'account-a', email_verified: true }) : new Response('private-provider-message', { status: 403 }),
  });
  await assert.rejects(api.list(scope), error => error instanceof DriveTransportError && error.status === 403 && !error.message.includes('private'));
});

test('downloads enforce the response byte cap while streaming and reject malformed pagination', async () => {
  let cancelled = false;
  const api = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async url => String(url).includes('userinfo') ? Response.json({ sub: 'account-a', email_verified: true })
      : new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(20)); }, cancel() { cancelled = true; } })),
  });
  await assert.rejects(api.download('file', 10), /limit/i);
  assert.equal(cancelled, true);
  const malformed = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async url => Response.json(String(url).includes('userinfo') ? { sub: 'account-a', email_verified: true } : { changes: [] }),
  });
  await assert.rejects(malformed.changes('cursor'), /cursor|page/i);
});

test('malformed UTF-8 is classified as invalid content rather than a retryable connection failure', async () => {
  const api = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async url => String(url).includes('userinfo') ? Response.json({ sub: 'account-a', email_verified: true }) : new Response(Uint8Array.of(255)),
  });
  await assert.rejects(api.download('malformed', 100), error => error instanceof Error && error.constructor.name === 'DriveContentError');
});
