// Record snapshot file format for Drive: encodes one record's native Automerge document, of any synced kind, and checks
// every incoming snapshot before it is trusted.
import * as v from 'valibot';
import { canonicalJson, decodeBytes, encodeBytes } from '../encoding';
import { loadRecordDocument, projectRecordDocument, type RecordView } from '../recordDocument';
import { recordTypes, type RecordType } from '../recordKinds';
import { initializeTaskRuntime } from '../taskRuntime';
import type { DriveScope } from './driveTransport';

export type SnapshotLimits = { nativeBytes: number; envelopeBytes: number; projectedBytes: number };
export type RecordKey = { type: RecordType; id: string };
export type ValidatedRecordSnapshot = RecordKey & { publicationId: string; bytes: Uint8Array; view: RecordView };
export class SnapshotError extends Error {
  constructor(readonly classification: 'invalid' | 'unsupported' | 'oversize') {
    super(classification === 'oversize' ? 'Record snapshot exceeds the size limit' : `${classification} record snapshot`);
  }
}

const hashSchema = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const supportedSchema = v.object({ version: v.literal(1), encoding: v.literal('automerge-3.5.0'), applicationVersion: v.literal(1) });
const envelopeSchema = v.strictObject({
  ...supportedSchema.entries,
  entity: v.picklist(recordTypes),
  publicationId: v.string(),
  appDataId: v.string(),
  generation: v.number(),
  entityId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  heads: v.pipe(v.array(hashSchema), v.minLength(1)),
  nativeLength: v.number(),
  digest: hashSchema,
  native: v.string(),
});

export async function encodeRecordSnapshot(publicationId: string, scope: DriveScope, key: RecordKey, bytes: Uint8Array, limits: SnapshotLimits): Promise<string> {
  const view = await validateNative(bytes, scope, key, limits);
  const body = canonicalJson({
    version: 1, entity: key.type, encoding: 'automerge-3.5.0', applicationVersion: 1,
    publicationId, appDataId: scope.appDataId, generation: scope.generation, entityId: key.id,
    heads: view.heads, nativeLength: bytes.length, digest: await bytesDigest(bytes), native: encodeBytes(bytes),
  });
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  return body;
}

export async function decodeRecordSnapshot(body: string, fileId: string, scope: DriveScope, limits: SnapshotLimits): Promise<ValidatedRecordSnapshot> {
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  let value: unknown;
  try { value = JSON.parse(body); } catch { throw new SnapshotError('invalid'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SnapshotError('invalid');
  if (!v.is(supportedSchema, value)) throw new SnapshotError('unsupported');
  if (!v.is(envelopeSchema, value) || value.publicationId !== fileId || value.appDataId !== scope.appDataId
    || value.generation !== scope.generation) throw new SnapshotError('invalid');
  let bytes: Uint8Array;
  try { bytes = decodeBytes(value.native); } catch { throw new SnapshotError('invalid'); }
  checkSize(bytes.length, limits.nativeBytes);
  if (value.nativeLength !== bytes.length || value.digest !== await bytesDigest(bytes)) throw new SnapshotError('invalid');
  const key = { type: value.entity, id: value.entityId };
  const view = await validateNative(bytes, scope, key, limits);
  if (canonicalJson(value.heads) !== canonicalJson(view.heads)) throw new SnapshotError('invalid');
  return { publicationId: fileId, ...key, bytes, view };
}

async function validateNative(bytes: Uint8Array, scope: DriveScope, key: RecordKey, limits: SnapshotLimits): Promise<RecordView> {
  checkSize(bytes.length, limits.nativeBytes);
  await initializeTaskRuntime();
  let view: RecordView;
  try { view = projectRecordDocument(key.type, loadRecordDocument(key.type, bytes)); } catch { throw new SnapshotError('invalid'); }
  if (view.record.appDataId !== scope.appDataId || view.record.id !== key.id) throw new SnapshotError('invalid');
  checkSize(new TextEncoder().encode(canonicalJson(view)).length, limits.projectedBytes);
  return view;
}

export function checkSize(size: number, limit: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid snapshot limit');
  if (size > limit) throw new SnapshotError('oversize');
}

export async function bytesDigest(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return new Uint8Array(hash).toHex();
}
