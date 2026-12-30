import { DriveTransportError, noteVersionMarker, transportMarker, type ClaimFile, type ContentTags, type DatasetClaim, type DatasetClaimTransport, type DriveContentTransport, type DriveFileSubject, type DriveRecordKey, type DriveScope, type DriveTransport, type MyDriveTransport, type PickedFile, type UploadSession, type UploadStep } from '../../src/shared/sync/drive/driveTransport';
import { sha256Hex } from '../../src/shared/sync/encoding';

// In-memory Drive for sync tests: objects, a Changes log, dataset claims, file contents with resumable upload sessions,
// the user's own My Drive copies and picked files, and switchable failures.
export class FakeDrive implements DriveTransport, DatasetClaimTransport, DriveContentTransport, MyDriveTransport {
  constructor(public accountSub = 'account-a') {}
  objects = new Map<string, { body: string; scope: DriveScope; record?: DriveRecordKey; noteId?: string }>();
  events: { id: string; removed: boolean }[] = [];
  creates: string[] = [];
  downloads = 0;
  ids = 0;
  offline = false;
  loseReply = false;
  pageSize = 1;
  afterCreate?: () => Promise<void>;
  beforeDownload?: () => Promise<void>;
  // Whether metadata reports a SHA-256 checksum, as Drive does for stored content.
  checksums = true;
  check() { if (this.offline) throw new DriveTransportError(0); }
  async generateId() { this.check(); return `file-${++this.ids}`; }
  async generateIds(count: number) { this.check(); return Array.from({ length: count }, () => `file-${++this.ids}`); }
  async create(id: string, source: DriveScope, body: string, subject?: DriveFileSubject) {
    this.check(); this.creates.push(id);
    if (this.objects.has(id)) throw new DriveTransportError(409);
    this.objects.set(id, { body, scope: source, ...subject && 'noteId' in subject ? { noteId: subject.noteId } : { record: subject } }); this.events.push({ id, removed: false });
    await this.afterCreate?.();
    if (this.loseReply) { this.loseReply = false; this.offline = true; throw new DriveTransportError(0); }
    return this.stored(this.objects.get(id)!.body);
  }
  async metadata(id: string) {
    this.check(); const item = this.objects.get(id);
    if (!item) throw new DriveTransportError(404);
    return {
      properties: { moddueTransport: item.noteId ? noteVersionMarker : transportMarker, appDataId: item.scope.appDataId, generation: String(item.scope.generation) },
      ...await this.stored(item.body),
    };
  }
  async stored(body: string) {
    return { size: new TextEncoder().encode(body).length, sha256: this.checksums ? await sha256Hex(body) : null };
  }
  async download(id: string) { this.check(); this.downloads++; await this.beforeDownload?.(); return this.objects.get(id)!.body; }
  async startCursor() { this.check(); return `c${this.events.length}`; }
  async list(source: DriveScope, token?: string) {
    this.check(); const all = [...this.objects].filter(([, value]) => value.scope.appDataId === source.appDataId && value.scope.generation === source.generation).map(([id]) => id);
    const offset = Number(token?.slice(1) ?? 0), end = offset + this.pageSize;
    return { files: all.slice(offset, end), next: end < all.length ? `l${end}` : null };
  }
  async listRecords(source: DriveScope) {
    this.check();
    const files = [...this.objects.values()].filter(value => !value.noteId && value.scope.appDataId === source.appDataId && value.scope.generation === source.generation);
    const records = new Map(files.flatMap(file => file.record ? [[`${file.record.type}:${file.record.id}`, file.record] as const] : []));
    return { records: [...records.values()], unlabelled: files.filter(file => !file.record).length };
  }
  claims: ClaimFile[] = [];
  async createClaim(id: string, claim: DatasetClaim) {
    this.check();
    if (this.claims.some(item => item.id === id)) throw new DriveTransportError(409);
    this.claims.push({ id, ...claim, createdTime: new Date(Date.UTC(2026, 0, 1, 0, 0, this.claims.length)).toISOString() });
  }
  async listClaims() { this.check(); return [...this.claims]; }
  async changes(token: string) {
    this.check(); const offset = Number(token.slice(1)), end = Math.min(offset + this.pageSize, this.events.length);
    return { files: this.events.slice(offset, end), next: end < this.events.length ? `c${end}` : null, cursor: end < this.events.length ? null : `c${end}` };
  }

  contentFiles = new Map<string, { bytes: Uint8Array<ArrayBuffer>; scope: DriveScope; contentRef: string }>();
  sessions = new Map<string, { fileId: string; scope: DriveScope; tags: ContentTags; bytes: Uint8Array<ArrayBuffer>; received: number }>();
  sessionsStarted = 0;
  // Sessions Google refuses in a way the browser reports like a dropped connection (status 0).
  brokenSessions = new Set<string>();
  dropNextStatus = false;
  pieces = 0;
  ranges: [number, number][] = [];
  // Drive keeps at most this many bytes of the next piece, as when a connection drops part-way through it.
  keepOfNextPiece: number | null = null;
  loseNextPieceReply = false;
  quotaFull = false;
  failRangeAfter: number | null = null;
  async findContent(source: DriveScope, contentRef: string) {
    this.check();
    return Promise.all([...this.contentFiles].filter(([, file]) => file.contentRef === contentRef && file.scope.appDataId === source.appDataId
      && file.scope.generation === source.generation).map(async ([id, file]) => ({ id, size: file.bytes.length, sha256: this.checksums ? await sha256Bytes(file.bytes) : null })));
  }
  async startUpload(fileId: string, source: DriveScope, tags: ContentTags): Promise<UploadSession> {
    this.check(); this.sessionsStarted++;
    if (this.quotaFull) throw new DriveTransportError(403, 'storageQuotaExceeded');
    const url = `session-${fileId}`;
    this.sessions.set(url, { fileId, scope: source, tags, bytes: new Uint8Array(tags.size), received: 0 });
    return { fileId, url };
  }
  async uploadPiece(session: UploadSession, piece: Blob, start: number, total: number): Promise<UploadStep> {
    this.check(); this.pieces++;
    if (this.quotaFull) throw new DriveTransportError(403, 'storageQuotaExceeded');
    const open = this.sessionFor(session);
    if (start !== open.received || total !== open.tags.size) throw new Error('Fake Drive: piece out of order');
    let bytes = new Uint8Array(await piece.arrayBuffer());
    if (this.keepOfNextPiece !== null) { bytes = bytes.slice(0, this.keepOfNextPiece); this.keepOfNextPiece = null; }
    open.bytes.set(bytes, start);
    open.received += bytes.length;
    const step = await this.step(session.url);
    if (this.loseNextPieceReply) { this.loseNextPieceReply = false; throw new DriveTransportError(0); }
    if (bytes.length < piece.size) throw new DriveTransportError(0);
    return step;
  }
  async uploadStatus(session: UploadSession): Promise<UploadStep> {
    this.check();
    if (this.dropNextStatus) { this.dropNextStatus = false; throw new DriveTransportError(0); }
    this.sessionFor(session);
    return this.step(session.url);
  }
  async downloadRange(fileId: string, start: number, end: number) {
    this.check();
    if (this.failRangeAfter !== null && this.ranges.length >= this.failRangeAfter) throw new DriveTransportError(0);
    this.ranges.push([start, end]);
    const file = this.contentFiles.get(fileId);
    if (!file) throw new DriveTransportError(404);
    return file.bytes.slice(start, end);
  }
  putContent(id: string, source: DriveScope, contentRef: string, bytes: Uint8Array<ArrayBuffer>) {
    this.contentFiles.set(id, { bytes, scope: source, contentRef });
  }
  async contentBytes(source: DriveScope) {
    this.check();
    return [...this.contentFiles.values()].filter(file => file.scope.appDataId === source.appDataId).reduce((sum, file) => sum + file.bytes.length, 0);
  }

  // My Drive: folders by tag, and copies with the folder each went into.
  folders = new Map<string, { id: string; name: string; parentId: string | null }>();
  copies: { fileId: string; folderId: string; name: string; copyOf: string }[] = [];
  picked = new Map<string, { file: PickedFile; bytes: Uint8Array<ArrayBuffer> }>();
  missingFileAccess = false;
  private checkMyDrive() { this.check(); if (this.missingFileAccess) throw new DriveTransportError(403, 'insufficientPermissions'); }
  async ensureFolder({ name, parentId, moduleId, folderId }: { name: string; parentId: string | null; moduleId?: string | null; folderId?: string }) {
    this.checkMyDrive();
    const tag = folderId ? `folder:${folderId}` : moduleId === undefined ? 'root' : moduleId ?? 'general';
    if (!this.folders.has(tag)) this.folders.set(tag, { id: `folder-${tag}`, name, parentId });
    return this.folders.get(tag)!.id;
  }
  // Only finished uploads exist in Drive.
  savedCopies() { return this.copies.filter(copy => this.contentFiles.has(copy.fileId)); }
  async hasCopy(folderId: string, copyOf: string) {
    this.checkMyDrive();
    return this.savedCopies().some(copy => copy.folderId === folderId && copy.copyOf === copyOf);
  }
  async startCopy(folderId: string, copy: { name: string; mimeType: string; size: number; copyOf: string }) {
    this.checkMyDrive();
    const [fileId] = await this.generateIds(1);
    this.copies.push({ fileId, folderId, name: copy.name, copyOf: copy.copyOf });
    return this.startUpload(fileId, { accountSub: this.accountSub, appDataId: 'my-drive', generation: 1 }, { ...copy, contentRef: copy.copyOf });
  }
  async removeCopy(fileId: string) {
    this.checkMyDrive();
    this.contentFiles.delete(fileId);
  }
  async pickedFile(id: string) {
    this.checkMyDrive();
    const found = this.picked.get(id);
    if (!found) throw new DriveTransportError(404);
    return found.file;
  }
  async pick(id: string, name: string, bytes: Uint8Array<ArrayBuffer>, more: Partial<PickedFile> = {}) {
    this.picked.set(id, { bytes, file: { id, name, mimeType: 'application/pdf', size: bytes.length, sha256: await sha256Bytes(bytes), ...more } });
    this.putContent(id, { accountSub: this.accountSub, appDataId: 'my-drive', generation: 1 }, id, bytes);
  }
  private sessionFor(session: UploadSession) {
    if (this.brokenSessions.has(session.url)) throw new DriveTransportError(0);
    const open = this.sessions.get(session.url);
    if (!open) throw new DriveTransportError(404);
    return open;
  }
  private async step(url: string): Promise<UploadStep> {
    const open = this.sessions.get(url)!;
    if (open.received < open.tags.size) return { status: 'partial', received: open.received };
    if (!this.contentFiles.has(open.fileId)) this.putContent(open.fileId, open.scope, open.tags.contentRef, open.bytes);
    return { status: 'done', stored: { size: open.bytes.length, sha256: this.checksums ? await sha256Bytes(open.bytes) : null } };
  }
}

async function sha256Bytes(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex();
}
