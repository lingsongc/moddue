import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriveTransport, DriveTransportError } from '../../src/shared/sync/drive/driveTransport';

const scope = { accountSub: 'account-a', appDataId: 'dataset-a', generation: 1 };

test('Drive adapter verifies identity and uses app-data scope and pre-generated IDs', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const responses = [
    { sub: 'account-a', email_verified: true }, { ids: ['file-1', 'file-2'] }, { id: 'file-1', size: '16', sha256Checksum: 'AB12' },
    { files: [{ id: 'file-1', appProperties: { moddueTransport: 'task-snapshot-v1', appDataId: 'dataset-a', generation: '1' } }], nextPageToken: 'next' },
    { changes: [{ fileId: 'file-1', removed: true }], newStartPageToken: 'cursor-2' },
  ];
  const api = await createDriveTransport({ accessToken: 'secret-test-token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
    fetch: async (url, init) => {
      calls.push({ url: new URL(String(url)), init });
      return Response.json(responses.shift());
    },
  });
  assert.deepEqual(await api.generateIds(2), ['file-1', 'file-2']);
  assert.deepEqual(await api.create('file-1', scope, '{"fixture":true}', { type: 'task', id: 'task-1' }), { size: 16, sha256: 'ab12' });
  assert.deepEqual(await api.list(scope), { files: ['file-1'], next: 'next' });
  assert.deepEqual(await api.changes('cursor-1'), { files: [{ id: 'file-1', removed: true }], next: null, cursor: 'cursor-2' });
  assert.equal(calls[1].url.searchParams.get('space'), 'appDataFolder');
  assert.equal(calls[1].url.searchParams.get('count'), '2');
  assert.match(String(calls[2].init?.body), /"id":"file-1"/);
  assert.match(String(calls[2].init?.body), /"parents":\["appDataFolder"\]/);
  assert.equal(calls[3].url.searchParams.get('spaces'), 'appDataFolder');
  assert.equal(calls[4].url.searchParams.get('spaces'), 'appDataFolder');
  assert.equal(calls[2].init?.credentials, 'omit');
});

test('cancelling a run aborts its pending Drive request as a connection failure', async () => {
  const controller = new AbortController();
  const api = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
    signal: controller.signal,
    fetch: async (url, init) => String(url).includes('userinfo')
      ? Response.json({ sub: 'account-a', email_verified: true })
      : new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))),
  });
  const listing = api.list(scope);
  controller.abort();
  await assert.rejects(listing, (error: unknown) => error instanceof DriveTransportError && error.status === 0);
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

function claimApi(pages: unknown[], calls: { url: URL; init?: RequestInit }[] = []) {
  return createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async (url, init) => {
      if (String(url).includes('userinfo')) return Response.json({ sub: 'account-a', email_verified: true });
      calls.push({ url: new URL(String(url)), init });
      return Response.json(pages.shift());
    },
  });
}
const claimProps = (appDataId: string, generation = '1') => ({ moddueDataset: 'dataset-claim-v1', appDataId, generation });

test('listClaims follows pages and orders by createdTime then id', async () => {
  const calls: { url: URL }[] = [];
  const api = await claimApi([
    { files: [{ id: 'b', appProperties: claimProps('ws-b'), createdTime: '2026-12-05T10:00:00.000Z' }], nextPageToken: 'p2' },
    { files: [
      { id: 'a', appProperties: claimProps('ws-a'), createdTime: '2026-12-05T10:00:00.000Z' },
      { id: 'c', appProperties: claimProps('ws-c'), createdTime: '2026-12-05T09:00:00.000Z' },
    ] },
  ], calls);
  assert.deepEqual((await api.listClaims()).map(claim => claim.id), ['c', 'a', 'b']);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url.searchParams.get('pageToken'), 'p2');
  assert.equal(calls[0].url.searchParams.get('spaces'), 'appDataFolder');
  assert.match(calls[0].url.searchParams.get('q') ?? '', /dataset-claim-v1/);
});

test('listClaims ignores claims with invalid properties', async () => {
  const api = await claimApi([{ files: [
    { id: 'ok', appProperties: claimProps('ws'), createdTime: '2026-12-05T10:00:00.000Z' },
    { id: 'no-id', appProperties: { moddueDataset: 'dataset-claim-v1', generation: '1' }, createdTime: '2026-12-05T09:00:00.000Z' },
    { id: 'bad-gen', appProperties: claimProps('ws', 'x'), createdTime: '2026-12-05T09:00:00.000Z' },
    { id: 'bad-time', appProperties: claimProps('ws'), createdTime: 'not a date' },
  ] }]);
  assert.deepEqual(await api.listClaims(), [{ id: 'ok', appDataId: 'ws', generation: 1, createdTime: '2026-12-05T10:00:00.000Z' }]);
});

test('createClaim tags the file as a dataset claim', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const api = await claimApi([{ id: 'claim-1', size: '50' }], calls);
  await api.createClaim('claim-1', { appDataId: 'ws', generation: 1 });
  const body = String(calls[0].init?.body);
  assert.match(body, /"appProperties":\{"moddueDataset":"dataset-claim-v1","appDataId":"ws","generation":"1"\}/);
  assert.match(body, /"parents":\["appDataFolder"\]/);
  assert.match(body, /\{"appDataId":"ws","generation":1,"schemaVersion":1\}/);
});

async function stubbedTransport(responses: unknown[], calls: { url: URL; init?: RequestInit }[] = []) {
  return createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, 'account-a', {
    fetch: async (url, init) => {
      calls.push({ url: new URL(String(url)), init });
      if (String(url).includes('userinfo')) return Response.json({ sub: 'account-a', email_verified: true });
      const next = responses.shift();
      return next instanceof Response ? next : Response.json(next);
    },
  });
}

test('record uploads carry the record type and ID as file properties', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const api = await stubbedTransport([{ id: 'f1', size: '16' }], calls);
  await api.create('f1', scope, '{"fixture":true}', { type: 'module', id: 'module-1' });
  assert.match(String(calls.at(-1)?.init?.body), /"entityType":"module","entityId":"module-1"/);
});

test("file details report Drive's SHA-256 checksum, or none when Drive omits it", async () => {
  const api = await stubbedTransport([
    { id: 'f1', appProperties: {}, size: '3', sha256Checksum: 'ABC123' },
    { id: 'f2', appProperties: {}, size: '3' },
  ]);
  assert.equal((await api.metadata('f1')).sha256, 'abc123');
  assert.equal((await api.metadata('f2')).sha256, null);
});

test('listing records pages through files and counts unlabelled ones', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const file = (id: string, entityType?: string, entityId?: string) => ({ id, appProperties: {
    moddueTransport: 'record-snapshot-v1', appDataId: 'dataset-a', generation: '1', ...(entityType ? { entityType, entityId } : {}),
  } });
  const api = await stubbedTransport([
    { files: [file('1', 'task', 'b'), file('2', 'task', 'a')], nextPageToken: 'p2' },
    { files: [file('3', 'task', 'a'), file('4'), file('5', 'module', 'a'), file('6', 'unknown', 'x')] },
  ], calls);
  assert.deepEqual(await api.listRecords(scope), {
    records: [{ type: 'task', id: 'b' }, { type: 'task', id: 'a' }, { type: 'module', id: 'a' }], unlabelled: 2,
  });
  const query = calls.find(call => call.url.pathname.endsWith('/files'))!.url.searchParams.get('q')!;
  assert.match(query, /moddueTransport/);
  assert.match(query, /dataset-a/);
  assert.match(query, /'generation' and value='1'/);
  assert.equal(calls.at(-1)?.url.searchParams.get('pageToken'), 'p2');
});

test('a failing record listing throws instead of reporting none', async () => {
  const api = await stubbedTransport([new Response('server', { status: 500 })]);
  await assert.rejects(api.listRecords(scope), DriveTransportError);
});
