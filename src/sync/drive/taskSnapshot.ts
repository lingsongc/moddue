import { canonicalTaskValue, loadTaskDocument, projectTaskDocument, type TaskView } from '../taskDocument';
import { initializeTaskRuntime } from '../taskRuntime';
import type { DriveScope } from './driveTransport';

export type SnapshotLimits = { nativeBytes: number; envelopeBytes: number; projectedBytes: number };
export type ValidatedTaskSnapshot = { publicationId: string; taskId: string; bytes: Uint8Array; view: TaskView };
export class SnapshotError extends Error {
  constructor(readonly classification: 'invalid' | 'unsupported' | 'oversize') {
    super(classification === 'oversize' ? 'Task snapshot exceeds the harness limit' : `${classification} task snapshot`);
  }
}

export async function encodeTaskSnapshot(publicationId: string, scope: DriveScope, taskId: string, bytes: Uint8Array, limits: SnapshotLimits): Promise<string> {
  const view = await validateNative(bytes, scope, taskId, limits);
  const body = canonicalTaskValue({ version: 1, entity: 'task', encoding: 'automerge-3.5.0', applicationVersion: 1,
    publicationId, appDataId: scope.appDataId, generation: scope.generation, taskId,
    heads: view.heads, nativeLength: bytes.length, digest: await digest(bytes), native: encodeBytes(bytes) });
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  return body;
}

export async function decodeTaskSnapshot(body: string, fileId: string, scope: DriveScope, limits: SnapshotLimits): Promise<ValidatedTaskSnapshot> {
  checkSize(new TextEncoder().encode(body).length, limits.envelopeBytes);
  let value: Record<string, unknown>;
  try { value = JSON.parse(body); } catch { throw new SnapshotError('invalid'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SnapshotError('invalid');
  if (value.version !== 1 || value.encoding !== 'automerge-3.5.0' || value.applicationVersion !== 1) throw new SnapshotError('unsupported');
  const keys = ['version', 'entity', 'encoding', 'applicationVersion', 'publicationId', 'appDataId', 'generation', 'taskId', 'heads', 'nativeLength', 'digest', 'native'];
  if (Object.keys(value).sort().join(',') !== keys.sort().join(',') || value.entity !== 'task'
    || value.publicationId !== fileId || value.appDataId !== scope.appDataId || value.generation !== scope.generation
    || typeof value.taskId !== 'string' || !value.taskId.trim() || typeof value.native !== 'string'
    || !Array.isArray(value.heads) || !value.heads.length || value.heads.some(head => typeof head !== 'string' || !/^[a-f0-9]{64}$/.test(head))
    || typeof value.digest !== 'string' || !/^[a-f0-9]{64}$/.test(value.digest)) throw new SnapshotError('invalid');
  let bytes: Uint8Array;
  try { bytes = decodeBytes(value.native); } catch { throw new SnapshotError('invalid'); }
  checkSize(bytes.length, limits.nativeBytes);
  if (value.nativeLength !== bytes.length || value.digest !== await digest(bytes)) throw new SnapshotError('invalid');
  const view = await validateNative(bytes, scope, value.taskId, limits);
  if (canonicalTaskValue(value.heads) !== canonicalTaskValue(view.heads)) throw new SnapshotError('invalid');
  return { publicationId: fileId, taskId: value.taskId, bytes, view };
}

async function validateNative(bytes: Uint8Array, scope: DriveScope, taskId: string, limits: SnapshotLimits): Promise<TaskView> {
  checkSize(bytes.length, limits.nativeBytes);
  await initializeTaskRuntime();
  let view: TaskView;
  try { view = projectTaskDocument(loadTaskDocument(bytes)); } catch { throw new SnapshotError('invalid'); }
  if (view.record.appDataId !== scope.appDataId || view.record.id !== taskId) throw new SnapshotError('invalid');
  checkSize(new TextEncoder().encode(canonicalTaskValue(view)).length, limits.projectedBytes);
  return view;
}
function checkSize(size: number, limit: number): void {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid snapshot limit');
  if (size > limit) throw new SnapshotError('oversize');
}
export function encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export function decodeBytes(value: string): Uint8Array {
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (encodeBytes(bytes) !== value) throw new SnapshotError('invalid');
  return bytes;
}
async function digest(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
}
