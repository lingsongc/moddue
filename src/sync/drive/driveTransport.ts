// Drive HTTP adapter for the hidden appDataFolder: verifies the signed-in account and caps every response it reads.
export type DriveScope = { accountSub: string; appDataId: string; generation: number };
export type DriveGrant = { accessToken: string; expiresAt: number };
export type DriveFile = { id: string; removed: boolean };
export interface DriveTransport {
  readonly accountSub: string;
  generateId(): Promise<string>;
  create(id: string, scope: DriveScope, body: string): Promise<void>;
  metadata(id: string): Promise<{ properties: Record<string, unknown>; size: number }>;
  download(id: string, maxBytes: number): Promise<string>;
  startCursor(): Promise<string>;
  list(scope: DriveScope, page?: string): Promise<{ files: string[]; next: string | null }>;
  changes(cursor: string): Promise<{ files: DriveFile[]; next: string | null; cursor: string | null }>;
}

export const transportMarker = 'task-snapshot-v1';
const base = 'https://www.googleapis.com/drive/v3/';
const responseLimit = 1024 * 1024;
const knownReasons = ['storageQuotaExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'];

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

export class ResponseLimitError extends Error {
  constructor() { super('Drive response exceeds the byte limit'); }
}

export class DriveContentError extends Error {
  constructor() { super('Drive object contains invalid UTF-8'); }
}

export async function createDriveTransport(
  input: DriveGrant, expectedSub?: string, options: { fetch?: typeof fetch } = {},
): Promise<DriveTransport> {
  const grant = { ...input };
  const send = options.fetch ?? fetch;
  if (!grant.accessToken || typeof grant.accessToken !== 'string' || !Number.isFinite(grant.expiresAt)) throw new Error('Invalid Google grant');

  async function request(url: string, init: RequestInit = {}, maxBytes = responseLimit): Promise<string> {
    if (Date.now() >= grant.expiresAt - 5_000) throw new DriveTransportError(401);
    let response: Response;
    try {
      response = await send(url, {
        ...init, signal: AbortSignal.timeout(20_000), credentials: 'omit', cache: 'no-store',
        headers: { ...init.headers, Authorization: `Bearer ${grant.accessToken}` },
      });
    } catch {
      throw new DriveTransportError(0);
    }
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

  function checkAccount(scope: DriveScope): void {
    if (scope.accountSub !== accountSub) throw new Error('Drive account scope mismatch');
  }

  return {
    accountSub,

    async generateId() {
      const result = await json(`${base}files/generateIds?count=1&space=appDataFolder&type=files`);
      if (!Array.isArray(result.ids) || result.ids.length !== 1) throw new Error('Google returned invalid generated IDs');
      return text(result.ids[0]);
    },

    async create(id, scope, body) {
      checkAccount(scope);
      const boundary = `moddue_${crypto.randomUUID()}`;
      const metadata = {
        id: text(id), name: `${id}.json`, mimeType: 'application/json', parents: ['appDataFolder'],
        appProperties: { moddueTransport: transportMarker, appDataId: scope.appDataId, generation: String(scope.generation) },
      };
      const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`
        + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
      const file = await json('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: payload,
      });
      if (file.id !== id) throw new Error('Drive created an unexpected file identity');
    },

    async metadata(id) {
      const file = await json(`${base}files/${encodeURIComponent(text(id))}?fields=id,appProperties,size,trashed`);
      if (file.id !== id || file.trashed === true) throw new DriveTransportError(404);
      const size = Number(file.size);
      if (!Number.isSafeInteger(size) || size < 0) throw new Error('Drive returned an invalid object size');
      return { properties: object(file.appProperties ?? {}), size };
    },

    download(id, maxBytes) {
      return request(`${base}files/${encodeURIComponent(text(id))}?alt=media`, {}, maxBytes);
    },

    async startCursor() {
      const result = await json(`${base}changes/startPageToken?fields=startPageToken`);
      return text(result.startPageToken);
    },

    async list(scope, page) {
      checkAccount(scope);
      const escape = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
      const q = `trashed=false and appProperties has { key='moddueTransport' and value='${transportMarker}' }`
        + ` and appProperties has { key='appDataId' and value='${escape(scope.appDataId)}' }`
        + ` and appProperties has { key='generation' and value='${scope.generation}' }`;
      const params = new URLSearchParams({ spaces: 'appDataFolder', q, pageSize: '100', fields: 'nextPageToken,files(id,appProperties)' });
      if (page) params.set('pageToken', text(page));
      const result = await json(`${base}files?${params}`);
      if (!Array.isArray(result.files)) throw new Error('Drive returned an invalid file page');
      return { files: result.files.map(value => text(object(value).id)), next: optionalText(result.nextPageToken) };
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
