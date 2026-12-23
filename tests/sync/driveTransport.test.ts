import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriveTransport, DriveTransportError, isMissingFileAccess } from '../../src/shared/sync/drive/driveTransport';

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

test('note versions are listed with records and tagged with their note, but not counted as records', async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const api = await stubbedTransport([{ id: 'file-1', size: '2' }, { files: [] }, { files: [] }], calls);
  await api.create('file-1', scope, '{}', { noteId: 'n' });
  assert.match(String(calls.at(-1)!.init?.body), /"moddueTransport":"note-version-v1","noteId":"n"/);
  await api.list(scope);
  assert.match(calls.at(-1)!.url.searchParams.get('q')!, /\([^()]*record-snapshot-v1[^()]* or [^()]*note-version-v1[^()]*\)/);
  await api.listRecords(scope);
  assert.doesNotMatch(calls.at(-1)!.url.searchParams.get('q')!, /note-version-v1/);
});

test('a failing record listing throws instead of reporting none', async () => {
  const api = await stubbedTransport([new Response('server', { status: 500 })]);
  await assert.rejects(api.listRecords(scope), DriveTransportError);
});

async function contentApi(handle: (url: URL, init: RequestInit | undefined) => Response | Promise<Response>) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const api = await createDriveTransport({ accessToken: 'token', expiresAt: Date.now() + 60_000 }, scope.accountSub, {
    fetch: async (url, init) => {
      if (String(url).includes('userinfo')) return Response.json({ sub: 'account-a', email_verified: true });
      const parsed = new URL(String(url));
      calls.push({ url: parsed, init });
      return handle(parsed, init);
    },
  });
  return { api, calls };
}
const session = { fileId: 'file-9', url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc' };
const header = (init: RequestInit | undefined, name: string) => new Headers(init?.headers).get(name);

test('a content upload starts a resumable session tagged with the dataset and content', async () => {
  const { api, calls } = await contentApi(() => new Response(null, { status: 200, headers: { Location: session.url } }));
  assert.deepEqual(await api.startUpload('file-9', scope, { contentRef: 'ref-1', mimeType: 'application/pdf', size: 20 }), session);
  assert.equal(calls[0].url.searchParams.get('uploadType'), 'resumable');
  assert.equal(header(calls[0].init, 'X-Upload-Content-Type'), 'application/pdf');
  assert.equal(header(calls[0].init, 'X-Upload-Content-Length'), '20');
  const metadata = JSON.parse(String(calls[0].init?.body));
  assert.deepEqual(metadata.parents, ['appDataFolder']);
  assert.equal(metadata.id, 'file-9');
  assert.deepEqual(metadata.appProperties, { moddueContent: 'attachment-content-v1', appDataId: 'dataset-a', generation: '1', contentRef: 'ref-1' });
});

test('each piece reports how much Drive holds, and the last one what it stored', async () => {
  const replies = [
    new Response(null, { status: 308, headers: { Range: 'bytes=0-8388607' } }),
    new Response(null, { status: 308 }),
    Response.json({ id: 'file-9', size: '20', sha256Checksum: 'AB' }),
  ];
  const { api, calls } = await contentApi(() => replies.shift()!);
  assert.deepEqual(await api.uploadPiece(session, new Blob(['x'.repeat(10)]), 0, 20), { status: 'partial', received: 8388608 });
  assert.equal(header(calls[0].init, 'Content-Range'), 'bytes 0-9/20');
  assert.deepEqual(await api.uploadStatus(session, 20), { status: 'partial', received: 0 });
  assert.equal(header(calls[1].init, 'Content-Range'), 'bytes */20');
  assert.deepEqual(await api.uploadPiece(session, new Blob(['y'.repeat(10)]), 10, 20), { status: 'done', stored: { size: 20, sha256: 'ab' } });
});

test('a session Drive no longer knows is reported, and a session on another host is refused unsent', async () => {
  const { api, calls } = await contentApi(() => new Response(null, { status: 404 }));
  await assert.rejects(api.uploadStatus(session, 20), (error: unknown) => error instanceof DriveTransportError && error.status === 404);
  const before = calls.length;
  await assert.rejects(api.uploadStatus({ fileId: 'file-9', url: 'https://example.com/upload' }, 20));
  assert.equal(calls.length, before);
});

test('contents are found by their tags and downloaded by range, refusing a short body', async () => {
  const replies = [
    Response.json({ files: [{ id: 'file-9', size: '20', sha256Checksum: 'AB' }, { id: 'file-8', size: '20' }] }),
    new Response(new Uint8Array([1, 2, 3]), { status: 206 }),
    new Response(new Uint8Array([1, 2]), { status: 206 }),
  ];
  const { api, calls } = await contentApi(() => replies.shift()!);
  assert.deepEqual(await api.findContent(scope, 'ref-1'), [{ id: 'file-9', size: 20, sha256: 'ab' }, { id: 'file-8', size: 20, sha256: null }]);
  const query = calls[0].url.searchParams.get('q')!;
  assert.match(query, /moddueContent/);
  assert.match(query, /'ref-1'/);
  assert.match(query, /'dataset-a'/);
  assert.equal(calls[0].url.searchParams.get('spaces'), 'appDataFolder');
  assert.deepEqual([...await api.downloadRange('file-9', 0, 3)], [1, 2, 3]);
  assert.equal(header(calls[1].init, 'Range'), 'bytes=0-2');
  assert.equal(calls[1].url.searchParams.get('alt'), 'media');
  await assert.rejects(api.downloadRange('file-9', 3, 6));
});

test('a refusal for missing file access is told apart from other refusals', async () => {
  const refused = async (body: unknown) => {
    const { api } = await contentApi(() => Response.json(body, { status: 403 }));
    return api.pickedFile('x').then(() => null, (error: unknown) => error);
  };
  for (const reason of ['insufficientPermissions', 'insufficientScopes']) {
    assert.equal(isMissingFileAccess(await refused({ error: { errors: [{ reason }] } })), true, reason);
  }
  assert.equal(isMissingFileAccess(await refused({ error: { errors: [], details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } })), true);
  assert.equal(isMissingFileAccess(await refused({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } })), false);
});

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body));

test('My Drive folders are found by tag, the oldest first, and made only when missing', async () => {
  const replies: Response[] = [
    Response.json({ files: [{ id: 'older' }, { id: 'newer' }] }),
    Response.json({ files: [] }), Response.json({ ids: ['new-folder'] }), Response.json({ id: 'new-folder' }),
  ];
  const { api, calls } = await contentApi(() => replies.shift()!);
  assert.equal(await api.ensureFolder({ name: 'Moddue', parentId: null }), 'older');
  const search = calls[0].url.searchParams;
  assert.equal(search.get('spaces'), 'drive');
  assert.equal(search.get('orderBy'), 'createdTime');
  assert.match(search.get('q')!, /trashed=false/);
  assert.match(search.get('q')!, /key='moddueFolder' and value='root'/);
  assert.doesNotMatch(search.get('q')!, /name/);
  assert.equal(await api.ensureFolder({ name: 'CS2040S', parentId: 'older', moduleId: 'm1' }), 'new-folder');
  assert.equal(calls[2].url.searchParams.get('space'), 'drive');
  const created = body(calls[3].init);
  assert.deepEqual([created.name, created.parents, created.mimeType], ['CS2040S', ['older'], 'application/vnd.google-apps.folder']);
  assert.equal(created.appProperties.moddueFolder, 'm1');
});

test('General gets its own folder when the Moddue folder already exists', async () => {
  const { api } = await contentApi(url => Response.json(url.pathname.endsWith('generateIds') ? { ids: ['general'] }
    : url.searchParams.get('q')?.includes("value='root'") ? { files: [{ id: 'root' }] } : url.searchParams.has('q') ? { files: [] } : { id: 'general' }));
  const root = await api.ensureFolder({ name: 'Moddue', parentId: null });
  assert.equal(root, 'root');
  assert.equal(await api.ensureFolder({ name: 'General', parentId: root, moduleId: null }), 'general');
});

test('a folder inside a module is found by its own ID, not its name', async () => {
  const { api, calls } = await contentApi(() => Response.json({ files: [{ id: 'found' }] }));
  assert.equal(await api.ensureFolder({ name: 'Slides', parentId: 'module-folder', moduleId: 'm1', folderId: 'f1' }), 'found');
  assert.match(calls[0].url.searchParams.get('q')!, /key='moddueFolder' and value='folder:f1'/);
});

test('a copy goes into its folder under the file’s name and is never marked as sync content', async () => {
  const { api, calls } = await contentApi(url => url.pathname.endsWith('generateIds') ? Response.json({ ids: ['copy-1'] })
    : new Response(null, { status: 200, headers: { Location: session.url } }));
  assert.deepEqual(await api.startCopy('folder', { name: "Bob's.pdf", mimeType: 'application/pdf', size: 20, contentRef: 'ref-1' }), { fileId: 'copy-1', url: session.url });
  const metadata = body(calls[1].init);
  assert.deepEqual([metadata.name, metadata.parents], ["Bob's.pdf", ['folder']]);
  assert.deepEqual(metadata.appProperties, { moddueCopy: 'file-v1', moddueCopyOf: 'ref-1' });
});

test('an existing copy counts only in its folder and out of the trash', async () => {
  const replies = [Response.json({ files: [{ id: 'copy-1' }] }), Response.json({ files: [] })];
  const { api, calls } = await contentApi(() => replies.shift()!);
  assert.equal(await api.hasCopy('folder', 'ref-1'), true);
  assert.equal(await api.hasCopy('folder', 'ref-2'), false);
  const q = calls[0].url.searchParams.get('q')!;
  assert.match(q, /trashed=false/);
  assert.match(q, /'folder' in parents/);
  assert.match(q, /key='moddueCopyOf' and value='ref-1'/);
});

test('a picked file is described, and one that is trashed or may not be downloaded is refused', async () => {
  const picked = { id: 'p1', name: 'Slides.pdf', mimeType: 'application/pdf', size: '20', sha256Checksum: 'AB', capabilities: { canDownload: true } };
  const replies = [picked, { ...picked, trashed: true }, { ...picked, capabilities: { canDownload: false } }, { ...picked, size: undefined, mimeType: 'application/vnd.google-apps.document' }];
  const { api, calls } = await contentApi(() => Response.json(replies.shift()));
  assert.deepEqual(await api.pickedFile('p1'), { id: 'p1', name: 'Slides.pdf', mimeType: 'application/pdf', size: 20, sha256: 'ab' });
  assert.equal(calls[0].url.searchParams.get('supportsAllDrives'), 'true');
  const gone = (error: unknown) => error instanceof DriveTransportError && error.status === 404;
  await assert.rejects(api.pickedFile('p1'), gone);
  await assert.rejects(api.pickedFile('p1'), gone);
  assert.equal((await api.pickedFile('p1')).size, 0);
});

test('the space files use adds up every page of this dataset’s contents', async () => {
  const replies = [{ files: [{ id: 'a', size: '20' }, { id: 'b', size: '5' }], nextPageToken: 'p2' }, { files: [{ id: 'c', size: '7' }] }];
  const { api, calls } = await contentApi(() => Response.json(replies.shift()));
  assert.equal(await api.contentBytes(scope), 32);
  assert.match(calls[0].url.searchParams.get('q')!, /'dataset-a'/);
  assert.equal(calls[1].url.searchParams.get('pageToken'), 'p2');
});

test('taking back a copy deletes only that file', async () => {
  const { api, calls } = await contentApi(() => new Response(null, { status: 204 }));
  await api.removeCopy('copy-1');
  assert.deepEqual(calls.map(call => [call.init?.method, call.url.pathname]), [['DELETE', '/drive/v3/files/copy-1']]);
});
