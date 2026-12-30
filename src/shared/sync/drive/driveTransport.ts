// Drive HTTP adapter: verifies the signed-in account and caps every response it reads. In the hidden appDataFolder it
// carries record snapshots, note versions, dataset claims and, through resumable uploads and ranged downloads, file contents. In My Drive
// it makes the user's own copies of files and reads the files they picked.
import { canonicalJson } from '../encoding';
import { recordTypes, type RecordType } from '../recordKinds';

export type DriveScope = { accountSub: string; appDataId: string; generation: number };
type DriveGrant = { accessToken: string; expiresAt: number };
export type DriveFile = { id: string; removed: boolean };
export type DriveRecordKey = { type: RecordType; id: string };
/** What a synced file holds: one record, or one version of a note's text. */
export type DriveFileSubject = DriveRecordKey | { noteId: string };
// What Drive stored: the content size and its hex SHA-256 checksum, or null when Drive doesn't report one.
export type StoredContent = { size: number; sha256: string | null };
export interface DriveTransport {
  readonly accountSub: string;
  generateIds(count: number): Promise<string[]>;
  create(id: string, scope: DriveScope, body: string, subject: DriveFileSubject): Promise<StoredContent>;
  metadata(id: string): Promise<StoredContent & { properties: Record<string, unknown> }>;
  download(id: string, maxBytes: number): Promise<string>;
  startCursor(): Promise<string>;
  /** Record files and note versions together. */
  list(scope: DriveScope, page?: string): Promise<{ files: string[]; next: string | null }>;
  listRecords(scope: DriveScope): Promise<{ records: DriveRecordKey[]; unlabelled: number }>;
  changes(cursor: string): Promise<{ files: DriveFile[]; next: string | null; cursor: string | null }>;
}

export const contentMarker = 'attachment-content-v1';
export type ContentTags = { contentRef: string; mimeType: string; size: number };
export type UploadSession = { fileId: string; url: string };
export type UploadStep = { status: 'partial'; received: number } | { status: 'done'; stored: StoredContent };
export type ContentFile = { id: string; size: number; sha256: string | null };
export interface DriveContentTransport {
  readonly accountSub: string;
  generateIds(count: number): Promise<string[]>;
  findContent(scope: DriveScope, contentRef: string): Promise<ContentFile[]>;
  startUpload(fileId: string, scope: DriveScope, tags: ContentTags): Promise<UploadSession>;
  uploadPiece(session: UploadSession, piece: Blob, start: number, total: number): Promise<UploadStep>;
  /** Throws DriveTransportError 404 or 410 when Drive no longer knows the session. */
  uploadStatus(session: UploadSession, total: number): Promise<UploadStep>;
  /** How much space this dataset's uploaded contents use, deleted files' included. */
  contentBytes(scope: DriveScope): Promise<number>;
  /** Bytes from start up to, not including, end; a body of any other length is refused. */
  downloadRange(fileId: string, start: number, end: number): Promise<Uint8Array<ArrayBuffer>>;
}

// Tags on what Moddue puts in My Drive; sync looks only for its own markers in the hidden folder, so it never reads these.
const copyFolderMarker = 'folder-v1';
const copyFileMarker = 'file-v1';
const folderMimeType = 'application/vnd.google-apps.folder';
export type PickedFile = { id: string; name: string; mimeType: string; size: number; sha256: string | null };
export interface MyDriveTransport {
  readonly accountSub: string;
  /** The oldest live folder with this tag, or a new one. moduleId undefined means the Moddue folder, null General, and
   *  folderId a folder inside a module. */
  ensureFolder(folder: { name: string; parentId: string | null; moduleId?: string | null; folderId?: string }): Promise<string>;
  /** copyOf says exactly what a copy was made from. Drive allows 124 bytes for it and its tag's name together. */
  hasCopy(folderId: string, copyOf: string): Promise<boolean>;
  startCopy(folderId: string, copy: { name: string; mimeType: string; size: number; copyOf: string }): Promise<UploadSession>;
  /** Deletes a copy this device has just made, by its ID. */
  removeCopy(fileId: string): Promise<void>;
  /** Finds files in shared drives too. Refuses one in the trash or that Drive won't let be downloaded, as a 404. */
  pickedFile(id: string): Promise<PickedFile>;
}

export const transportMarker = 'record-snapshot-v1';
export const noteVersionMarker = 'note-version-v1';
export const claimMarker = 'dataset-claim-v1';
export type DatasetClaim = { appDataId: string; generation: number };
export type ClaimFile = DatasetClaim & { id: string; createdTime: string };
export interface DatasetClaimTransport {
  readonly accountSub: string;
  generateId(): Promise<string>;
  createClaim(id: string, claim: DatasetClaim): Promise<void>;
  listClaims(): Promise<ClaimFile[]>;
}
const googleApis = 'https://www.googleapis.com';
const trustedOrigins = [googleApis, 'https://openidconnect.googleapis.com'];
const base = `${googleApis}/drive/v3/`;
const contentTimeout = 120_000;
const responseLimit = 1024 * 1024;
const missingAccessReasons = ['insufficientPermissions', 'insufficientScopes', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'];
const knownReasons = ['storageQuotaExceeded', 'rateLimitExceeded', 'userRateLimitExceeded', ...missingAccessReasons];

export class DriveTransportError extends Error {
  constructor(readonly status: number, readonly reason?: string) {
    super(status === 401 ? 'Google access expired or was revoked. Authorize again.'
      : status === 409 ? 'A Drive file with this ID already exists.'
      : status === 429 || reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded' ? 'Google is rate limiting this session. Retry later.'
      : reason === 'storageQuotaExceeded' ? 'Drive storage is full. Local work remains pending.'
      : status === 403 ? 'Google denied access. Check permission and quota before retrying.'
      : status === 404 ? 'A required Drive object is unavailable. Local work is preserved.'
      : status === 410 ? 'Drive rejected the saved sync position. Recovery is required.'
      : status === 0 ? 'Google could not be reached or timed out. Publication may be unconfirmed.'
      : 'Google returned an unsuccessful response. Local work is preserved.');
  }
}

/** Google refused because the user didn't allow file access at sign-in. */
export function isMissingFileAccess(error: unknown): boolean {
  return error instanceof DriveTransportError && error.status === 403 && missingAccessReasons.includes(error.reason ?? '');
}

// A timeout, conflict or server error may hide a create that Drive committed, so the caller must read back to decide.
export function mayHaveCommitted(error: unknown): boolean {
  return error instanceof DriveTransportError && (error.status === 0 || error.status === 409 || error.status >= 500);
}

export class ResponseLimitError extends Error {
  constructor() { super('Drive response exceeds the byte limit'); }
}

export class DriveContentError extends Error {
  constructor(message = 'Drive object contains invalid UTF-8') { super(message); }
}

export async function createDriveTransport(
  input: DriveGrant, expectedSub?: string, options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<DriveTransport & DatasetClaimTransport & DriveContentTransport & MyDriveTransport> {
  const grant = { ...input };
  const send = options.fetch ?? fetch;
  if (!grant.accessToken || typeof grant.accessToken !== 'string' || !Number.isFinite(grant.expiresAt)) throw new Error('Invalid Google grant');

  // Sends one authorised request; only a failure to get any reply is turned into an error here.
  async function call(url: string, init: RequestInit = {}, timeout = 20_000): Promise<Response> {
    // The access token only ever goes to Google, including to the upload session address Drive returned.
    if (!trustedOrigins.includes(new URL(url).origin)) throw new Error('Drive request to an unexpected host');
    if (Date.now() >= grant.expiresAt - 5_000) throw new DriveTransportError(401);
    try {
      return await send(url, {
        ...init, signal: options.signal ? AbortSignal.any([AbortSignal.timeout(timeout), options.signal]) : AbortSignal.timeout(timeout),
        credentials: 'omit', cache: 'no-store',
        headers: { ...init.headers, Authorization: `Bearer ${grant.accessToken}` },
      });
    } catch {
      throw new DriveTransportError(0);
    }
  }

  async function request(url: string, init: RequestInit = {}, maxBytes = responseLimit): Promise<string> {
    const response = await call(url, init);
    if (!response.ok) throw new DriveTransportError(response.status, await errorReason(response));
    try {
      return await boundedText(response, maxBytes);
    } catch (error) {
      if (error instanceof ResponseLimitError || error instanceof DriveContentError) throw error;
      throw new DriveTransportError(0);
    }
  }

  async function json(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
    try {
      return object(JSON.parse(await request(url, init)));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('Google returned invalid JSON');
      throw error;
    }
  }

  const profile = await json('https://openidconnect.googleapis.com/v1/userinfo');
  const accountSub = text(profile.sub);
  if (profile.email_verified !== true || (expectedSub !== undefined && accountSub !== expectedSub)) throw new Error('Google account identity mismatch');

  async function upload(id: string, appProperties: Record<string, string>, body: string): Promise<StoredContent> {
    const boundary = `moddue_${crypto.randomUUID()}`;
    const metadata = { id: text(id), name: `${id}.json`, mimeType: 'application/json', parents: ['appDataFolder'], appProperties };
    const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`
      + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    const file = await json('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,sha256Checksum', {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: payload,
    });
    if (file.id !== id) throw new Error('Drive created an unexpected file identity');
    return storedContent(file);
  }

  async function generateIds(count: number, space: 'appDataFolder' | 'drive' = 'appDataFolder'): Promise<string[]> {
    if (!Number.isSafeInteger(count) || count < 1 || count > 1000) throw new Error('Invalid generated ID count');
    const result = await json(`${base}files/generateIds?count=${count}&space=${space}&type=files`);
    if (!Array.isArray(result.ids) || result.ids.length !== count) throw new Error('Google returned invalid generated IDs');
    return result.ids.map(text);
  }

  function checkAccount(scope: DriveScope): void {
    if (scope.accountSub !== accountSub) throw new Error('Drive account scope mismatch');
  }

  const escape = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
  const tagged = (key: string, value: string) => ` and appProperties has { key='${key}' and value='${escape(value)}' }`;
  const contentQuery = (scope: DriveScope) => `trashed=false${tagged('moddueContent', contentMarker)}`
    + tagged('appDataId', scope.appDataId) + tagged('generation', String(scope.generation));

  async function startSession(metadata: Record<string, unknown> & { id: string }, mimeType: string, size: number): Promise<UploadSession> {
    const response = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,sha256Checksum', {
      method: 'POST', body: JSON.stringify(metadata), headers: {
        'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(size),
      },
    });
    if (!response.ok) throw new DriveTransportError(response.status, await errorReason(response));
    await response.body?.cancel();
    const url = response.headers.get('Location');
    if (!url || new URL(url).origin !== googleApis) throw new Error('Drive returned an invalid upload session');
    return { fileId: metadata.id, url };
  }

  // IDs of matching files in My Drive, oldest first.
  async function findInMyDrive(q: string): Promise<string[]> {
    const params = new URLSearchParams({ spaces: 'drive', q, orderBy: 'createdTime', pageSize: '10', fields: 'files(id)' });
    const result = await json(`${base}files?${params}`);
    if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
    return result.files.map(value => text(object(value).id));
  }

  // One page of this dataset's synced files of the given formats, with their properties.
  async function listPage(scope: DriveScope, markers: string[], page?: string): Promise<{ files: Record<string, unknown>[]; next: string | null }> {
    checkAccount(scope);
    const formats = markers.map(marker => `appProperties has { key='moddueTransport' and value='${marker}' }`).join(' or ');
    const q = `trashed=false and (${formats})`
      + ` and appProperties has { key='appDataId' and value='${escape(scope.appDataId)}' }`
      + ` and appProperties has { key='generation' and value='${scope.generation}' }`;
    const params = new URLSearchParams({ spaces: 'appDataFolder', q, pageSize: '100', fields: 'nextPageToken,files(id,appProperties)' });
    if (page) params.set('pageToken', text(page));
    const result = await json(`${base}files?${params}`);
    if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
    return { files: result.files.map(value => object(value)), next: optionalText(result.nextPageToken) };
  }

  return {
    accountSub,

    generateId: async () => (await generateIds(1))[0],
    generateIds: count => generateIds(count),

    async create(id, scope, body, subject) {
      checkAccount(scope);
      return upload(id, {
        appDataId: scope.appDataId, generation: String(scope.generation),
        ...'noteId' in subject ? { moddueTransport: noteVersionMarker, noteId: text(subject.noteId) }
          : { moddueTransport: transportMarker, entityType: subject.type, entityId: text(subject.id) },
      }, body);
    },

    async createClaim(id, claim) {
      const body = canonicalJson({ appDataId: claim.appDataId, generation: claim.generation, schemaVersion: 1 });
      await upload(id, { moddueDataset: claimMarker, appDataId: text(claim.appDataId), generation: String(claim.generation) }, body);
    },

    async listClaims() {
      const claims: ClaimFile[] = [];
      let page: string | null = null;
      do {
        const params = new URLSearchParams({
          spaces: 'appDataFolder', orderBy: 'createdTime', pageSize: '100',
          q: `trashed=false and appProperties has { key='moddueDataset' and value='${claimMarker}' }`,
          fields: 'nextPageToken,files(id,appProperties,createdTime)',
        });
        if (page) params.set('pageToken', page);
        const result = await json(`${base}files?${params}`);
        if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
        const next = optionalText(result.nextPageToken);
        if (next && next === page) throw new Error('Drive listing repeated its page token');
        for (const value of result.files) {
          const claim = readClaim(object(value));
          if (claim) claims.push(claim);
        }
        page = next;
      } while (page);
      return claims.sort((a, b) => Date.parse(a.createdTime) - Date.parse(b.createdTime) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },

    async metadata(id) {
      const file = await json(`${base}files/${encodeURIComponent(text(id))}?fields=id,appProperties,size,trashed,sha256Checksum`);
      if (file.id !== id || file.trashed === true) throw new DriveTransportError(404);
      return { properties: object(file.appProperties ?? {}), ...storedContent(file) };
    },

    download(id, maxBytes) {
      return request(`${base}files/${encodeURIComponent(text(id))}?alt=media`, {}, maxBytes);
    },

    async startCursor() {
      const result = await json(`${base}changes/startPageToken?fields=startPageToken`);
      return text(result.startPageToken);
    },

    async list(scope, page) {
      const result = await listPage(scope, [transportMarker, noteVersionMarker], page);
      return { files: result.files.map(file => text(file.id)), next: result.next };
    },

    // The distinct records among this dataset's files, read from their tags without downloading them.
    async listRecords(scope) {
      const records = new Map<string, DriveRecordKey>();
      let unlabelled = 0;
      let page: string | null = null;
      do {
        const result = await listPage(scope, [transportMarker], page ?? undefined);
        if (result.next && result.next === page) throw new Error('Drive listing repeated its page token');
        for (const file of result.files) {
          const { entityType, entityId } = object(file.appProperties ?? {});
          if (recordTypes.includes(entityType as RecordType) && typeof entityId === 'string' && entityId.trim()) {
            records.set(`${entityType}:${entityId}`, { type: entityType as RecordType, id: entityId });
          } else unlabelled += 1;
        }
        page = result.next;
      } while (page);
      return { records: [...records.values()], unlabelled };
    },

    async findContent(scope, contentRef) {
      checkAccount(scope);
      const q = contentQuery(scope) + tagged('contentRef', contentRef);
      const params = new URLSearchParams({ spaces: 'appDataFolder', q, pageSize: '100', fields: 'files(id,size,sha256Checksum)' });
      const result = await json(`${base}files?${params}`);
      if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
      return result.files.map(value => {
        const file = object(value);
        return { id: text(file.id), ...storedContent(file) };
      });
    },

    async startUpload(fileId, scope, tags) {
      checkAccount(scope);
      const metadata = { id: text(fileId), name: `${fileId}.bin`, mimeType: tags.mimeType, parents: ['appDataFolder'], appProperties: {
        moddueContent: contentMarker, appDataId: scope.appDataId, generation: String(scope.generation), contentRef: text(tags.contentRef),
      } };
      return startSession(metadata, tags.mimeType, tags.size);
    },

    async contentBytes(scope) {
      checkAccount(scope);
      let bytes = 0;
      let page: string | null = null;
      do {
        const params = new URLSearchParams({ spaces: 'appDataFolder', q: contentQuery(scope), pageSize: '1000', fields: 'nextPageToken,files(id,size)' });
        if (page) params.set('pageToken', page);
        const result = await json(`${base}files?${params}`);
        if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
        const next = optionalText(result.nextPageToken);
        if (next && next === page) throw new Error('Drive listing repeated its page token');
        for (const value of result.files) bytes += storedContent(object(value)).size;
        page = next;
      } while (page);
      return bytes;
    },

    async ensureFolder({ name, parentId, moduleId, folderId }) {
      const tag = folderId ? `folder:${folderId}` : moduleId === undefined ? 'root' : moduleId ?? 'general';
      const [existing] = await findInMyDrive(`trashed=false and mimeType='${folderMimeType}'${tagged('moddueCopy', copyFolderMarker)}${tagged('moddueFolder', tag)}`);
      if (existing) return existing;
      const [id] = await generateIds(1, 'drive');
      const created = await json(`${base}files?fields=id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ id, name, mimeType: folderMimeType, ...parentId ? { parents: [parentId] } : {},
          appProperties: { moddueCopy: copyFolderMarker, moddueFolder: tag } }),
      });
      if (created.id !== id) throw new Error('Drive created an unexpected file identity');
      return id;
    },

    async hasCopy(folderId, copyOf) {
      const found = await findInMyDrive(`trashed=false and '${escape(folderId)}' in parents${tagged('moddueCopy', copyFileMarker)}${tagged('moddueCopyOf', copyOf)}`);
      return found.length > 0;
    },

    async startCopy(folderId, copy) {
      const [id] = await generateIds(1, 'drive');
      return startSession({ id, name: copy.name, mimeType: copy.mimeType, parents: [folderId],
        appProperties: { moddueCopy: copyFileMarker, moddueCopyOf: text(copy.copyOf) } }, copy.mimeType, copy.size);
    },

    async removeCopy(fileId) {
      await request(`${base}files/${encodeURIComponent(text(fileId))}`, { method: 'DELETE' });
    },

    async pickedFile(id) {
      const file = await json(`${base}files/${encodeURIComponent(text(id))}?supportsAllDrives=true&fields=id,name,mimeType,size,sha256Checksum,trashed,capabilities(canDownload)`);
      if (file.id !== id || file.trashed === true || object(file.capabilities ?? {}).canDownload === false) throw new DriveTransportError(404);
      // Google's own document types report no size; they are refused by type, so none is needed.
      return { id, name: text(file.name), mimeType: text(file.mimeType), ...storedContent({ ...file, size: file.size ?? 0 }) };
    },

    async uploadPiece(session, piece, start, total) {
      const end = start + piece.size - 1;
      return uploadStep(await call(session.url, {
        method: 'PUT', body: piece, headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
      }, contentTimeout), session);
    },

    async uploadStatus(session, total) {
      return uploadStep(await call(session.url, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } }), session);
    },

    async downloadRange(fileId, start, end) {
      const response = await call(`${base}files/${encodeURIComponent(text(fileId))}?alt=media&supportsAllDrives=true`, {
        headers: { Range: `bytes=${start}-${end - 1}` },
      }, contentTimeout);
      if (!response.ok) throw new DriveTransportError(response.status, await errorReason(response));
      let body: ArrayBuffer;
      try { body = await response.arrayBuffer(); } catch { throw new DriveTransportError(0); }
      if (body.byteLength !== end - start) throw new DriveContentError('Drive returned a different length than asked for');
      return new Uint8Array(body);
    },

    async changes(cursor) {
      const params = new URLSearchParams({
        spaces: 'appDataFolder', pageToken: text(cursor), pageSize: '100',
        fields: 'nextPageToken,newStartPageToken,changes(fileId,removed)',
      });
      const result = await json(`${base}changes?${params}`);
      if (!Array.isArray(result.changes)) throw new Error('Drive returned an invalid Changes page');
      const next = optionalText(result.nextPageToken);
      const end = optionalText(result.newStartPageToken);
      if (!next && !end) throw new Error('Drive returned no discovery page cursor');
      const files = result.changes.map(value => {
        const file = object(value);
        return { id: text(file.fileId), removed: file.removed === true };
      });
      return { files, next, cursor: end };
    },
  };
}

// A claim another app version or a damaged upload wrote is ignored rather than trusted.
// A 308 says how much of the upload Drive holds (no Range header means none yet); a 200 or 201 says it is complete.
async function uploadStep(response: Response, session: UploadSession): Promise<UploadStep> {
  if (response.status === 308) {
    await response.body?.cancel();
    const range = /^bytes=0-(\d+)$/.exec(response.headers.get('Range') ?? '');
    return { status: 'partial', received: range ? Number(range[1]) + 1 : 0 };
  }
  if (!response.ok) throw new DriveTransportError(response.status, await errorReason(response));
  const file = object(JSON.parse(await boundedText(response, responseLimit)));
  if (file.id !== session.fileId) throw new Error('Drive created an unexpected file identity');
  return { status: 'done', stored: storedContent(file) };
}

function storedContent(file: Record<string, unknown>): StoredContent {
  const size = Number(file.size);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('Drive returned an invalid object size');
  return { size, sha256: optionalText(file.sha256Checksum)?.toLowerCase() ?? null };
}

function readClaim(file: Record<string, unknown>): ClaimFile | null {
  const properties = file.appProperties && typeof file.appProperties === 'object' ? file.appProperties as Record<string, unknown> : {};
  const generation = Number(properties.generation);
  if (typeof file.id !== 'string' || !file.id || typeof file.createdTime !== 'string' || Number.isNaN(Date.parse(file.createdTime))
    || properties.moddueDataset !== claimMarker || typeof properties.appDataId !== 'string' || !properties.appDataId.trim()
    || String(generation) !== properties.generation || !Number.isSafeInteger(generation) || generation < 1) return null;
  return { id: file.id, appDataId: properties.appDataId, generation, createdTime: file.createdTime };
}

// Reads only the known reason codes; provider response bodies never become user-visible errors.
async function errorReason(response: Response): Promise<string | undefined> {
  try {
    const value = JSON.parse(await boundedText(response, 16_384));
    const errors = Array.isArray(value?.error?.errors) ? value.error.errors : [];
    const details = Array.isArray(value?.error?.details) ? value.error.details : [];
    return [...errors, ...details].map(item => item?.reason).find(item => knownReasons.includes(item));
  } catch {
    return undefined;
  }
}

async function boundedText(response: Response, maxBytes: number): Promise<string> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid response limit');
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new ResponseLimitError();
  }
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ResponseLimitError();
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    throw new DriveContentError();
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Drive returned an invalid object');
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 4096) throw new Error('Drive returned an invalid identifier');
  return value;
}

function optionalText(value: unknown): string | null {
  return value === undefined ? null : text(value);
}
