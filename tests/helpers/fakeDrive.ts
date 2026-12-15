import { DriveTransportError, transportMarker, type ClaimFile, type DatasetClaim, type DatasetClaimTransport, type DriveRecordKey, type DriveScope, type DriveTransport } from '../../src/shared/sync/drive/driveTransport';
import { sha256Hex } from '../../src/shared/sync/encoding';

// In-memory Drive for sync tests: objects, a Changes log, dataset claims and switchable failures.
export class FakeDrive implements DriveTransport, DatasetClaimTransport {
  constructor(public accountSub = 'account-a') {}
  objects = new Map<string, { body: string; scope: DriveScope; record?: DriveRecordKey }>();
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
  async create(id: string, source: DriveScope, body: string, record?: DriveRecordKey) {
    this.check(); this.creates.push(id);
    if (this.objects.has(id)) throw new DriveTransportError(409);
    this.objects.set(id, { body, scope: source, record }); this.events.push({ id, removed: false });
    await this.afterCreate?.();
    if (this.loseReply) { this.loseReply = false; this.offline = true; throw new DriveTransportError(0); }
    return this.stored(this.objects.get(id)!.body);
  }
  async metadata(id: string) {
    this.check(); const item = this.objects.get(id);
    if (!item) throw new DriveTransportError(404);
    return {
      properties: { moddueTransport: transportMarker, appDataId: item.scope.appDataId, generation: String(item.scope.generation) },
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
    const files = [...this.objects.values()].filter(value => value.scope.appDataId === source.appDataId && value.scope.generation === source.generation);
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
}

