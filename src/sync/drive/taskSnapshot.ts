// Task snapshot file format for Drive: encodes a native task document and checks every incoming snapshot before it is trusted.
import { canonicalJson, decodeBytes, encodeBytes } from '../encoding';
import { loadTaskDocument, projectTaskDocument, type TaskView } from '../taskDocument';
import { initializeTaskRuntime } from '../taskRuntime';
import type { DriveScope } from './driveTransport';

export type SnapshotLimits = { nativeBytes: number; envelopeBytes: number; projectedBytes: number };
export type ValidatedTaskSnapshot = { publicationId: string; taskId: string; bytes: Uint8Array; view: TaskView };
export class SnapshotError extends Error {
  constructor(readonly classification: 'invalid' | 'unsupported' | 'oversize') {
    super(classification === 'oversize' ? 'Task snapshot exceeds the size limit' : `${classification} task snapshot`);
  }
}

const envelopeKeys = ['version', 'entity', 'encoding', 'applicationVersion', 'publicationId', 'appDataId', 'generation',
  'taskId', 'heads', 'nativeLength', 'digest', 'native'].sort().join(',');
const hashPattern = /^[a-f0-9]{64}$/;

export async function encodeTaskSnapshot(publicationId: string, scope: DriveScope, taskId: string, bytes: Uint8Array, limits: SnapshotLimits): Promise<string> {
  const view = await validateNative(bytes, scope, taskId, limits);
  const body = canonicalJson({
    version: 1, entity: 'task', encoding: 'automerge-3.5.0', applicationVersion: 1,
    publicationId, appDataId: scope.appDataId, generation: scope.generation, taskId,
    heads: view.heads, nativeLength: bytes.length, digest: await digest(bytes), native: encodeBytes(bytes),
  });
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  return body;
}

export async function decodeTaskSnapshot(body: string, fileId: string, scope: DriveScope, limits: SnapshotLimits): Promise<ValidatedTaskSnapshot> {
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  let value: Record<string, unknown>;
  try { value = JSON.parse(body); } catch { throw new SnapshotError('invalid'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SnapshotError('invalid');
  if (value.version !== 1 || value.encoding !== 'automerge-3.5.0' || value.applicationVersion !== 1) throw new SnapshotError('unsupported');
  if (Object.keys(value).sort().join(',') !== envelopeKeys || value.entity !== 'task'
    || value.publicationId !== fileId || value.appDataId !== scope.appDataId || value.generation !== scope.generation
    || typeof value.taskId !== 'string' || !value.taskId.trim() || typeof value.native !== 'string'
    || !Array.isArray(value.heads) || !value.heads.length || value.heads.some(head => typeof head !== 'string' || !hashPattern.test(head))
    || typeof value.digest !== 'string' || !hashPattern.test(value.digest)) throw new SnapshotError('invalid');
  let bytes: Uint8Array;
  try { bytes = decodeBytes(value.native); } catch { throw new SnapshotError('invalid'); }
  checkSize(bytes.length, limits.nativeBytes);
  if (value.nativeLength !== bytes.length || value.digest !== await digest(bytes)) throw new SnapshotError('invalid');
  const view = await validateNative(bytes, scope, value.taskId, limits);
  if (canonicalJson(value.heads) !== canonicalJson(view.heads)) throw new SnapshotError('invalid');
  return { publicationId: fileId, taskId: value.taskId, bytes, view };
}

async function validateNative(bytes: Uint8Array, scope: DriveScope, taskId: string, limits: SnapshotLimits): Promise<TaskView> {
  checkSize(bytes.length, limits.nativeBytes);
  await initializeTaskRuntime();
  let view: TaskView;
  try { view = projectTaskDocument(loadTaskDocument(bytes)); } catch { throw new SnapshotError('invalid'); }
  if (view.record.appDataId !== scope.appDataId || view.record.id !== taskId) throw new SnapshotError('invalid');
  checkSize(new TextEncoder().encode(canonicalJson(view)).length, limits.projectedBytes);
  return view;
}

function checkSize(size: number, limit: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid snapshot limit');
  if (size > limit) throw new SnapshotError('oversize');
}

async function digest(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
}
