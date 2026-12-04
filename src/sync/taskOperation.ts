import { isConsistentDeadline, isTaskStatus, type TaskRecord } from '../features/tasks/domain/task';
import { compareHybridClocks, parseHybridClock } from './hybridClock';

export type TaskValues = Pick<TaskRecord, 'title' | 'moduleId' | 'category' | 'status' | 'deadline'>;
export type TaskField = keyof TaskValues;
export type TaskFields = { [K in TaskField]: { value: TaskValues[K]; bases: readonly string[] } };
type Envelope = {
  schemaVersion: 1; opId: string; appDataId: string; generation: number; deviceId: string;
  seq: number; clock: string; editedAt: string; entityType: 'task'; entityId: string;
};
export type TaskOperation = Envelope & (
  | { kind: 'create'; lifecycleBase: readonly []; fields: TaskFields }
  | { kind: 'patch'; lifecycleBase: readonly string[]; fields: Partial<TaskFields> }
  | { kind: 'delete' | 'restore'; lifecycleBase: readonly string[]; fields: Partial<Record<TaskField, never>> }
);
export type OperationDecodeResult =
  | { kind: 'valid'; operation: TaskOperation; canonical: string }
  | { kind: 'unsupported' | 'invalid'; raw: string; reason: string };

export const taskFields: readonly TaskField[] = ['title', 'moduleId', 'category', 'status', 'deadline'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const envelopeKeys = ['schemaVersion', 'opId', 'appDataId', 'generation', 'deviceId', 'seq',
  'clock', 'editedAt', 'entityType', 'entityId', 'kind', 'lifecycleBase', 'fields'];

export function decodeTaskOperation(json: string): OperationDecodeResult {
  let input: unknown;
  try { input = JSON.parse(json); } catch { return { kind: 'invalid', raw: json, reason: 'invalid-json' }; }
  if (!isObject(input) || !Number.isSafeInteger(input.schemaVersion) || (input.schemaVersion as number) < 1
    || !nonblank(input.entityType) || !nonblank(input.kind)) {
    return { kind: 'invalid', raw: json, reason: 'invalid-envelope' };
  }
  if (input.schemaVersion !== 1 || input.entityType !== 'task' || !['create', 'patch', 'delete', 'restore'].includes(input.kind)) {
    return { kind: 'unsupported', raw: json, reason: 'unsupported-format' };
  }
  if (!exactKeys(input, envelopeKeys) || !isUuid(input.opId) || !isUuid(input.deviceId)
    || !nonblank(input.appDataId) || !nonblank(input.entityId) || !positiveInteger(input.generation)
    || !positiveInteger(input.seq) || !validInstant(input.editedAt) || !validClock(input.clock, input.deviceId)
    || !isObject(input.fields) || !validBases(input.lifecycleBase, input.opId)) {
    return { kind: 'invalid', raw: json, reason: 'invalid-envelope' };
  }
  const fields = input.fields;
  const keys = Object.keys(fields);
  const creating = input.kind === 'create';
  const lifecycle = input.kind === 'delete' || input.kind === 'restore';
  if ((lifecycle ? keys.length !== 0 : !keys.length) || keys.some(key => !taskFields.includes(key as TaskField))
    || (creating && keys.length !== taskFields.length)
    || (creating ? input.lifecycleBase.length !== 0 : input.lifecycleBase.length === 0)) {
    return { kind: 'invalid', raw: json, reason: 'invalid-fields' };
  }
  for (const key of keys) {
    const field = fields[key];
    if (!isObject(field) || !exactKeys(field, ['value', 'bases']) || !validBases(field.bases, input.opId)
      || (creating && field.bases.length > 0) || !validFieldValue(key as TaskField, field.value)) {
      return { kind: 'invalid', raw: json, reason: 'invalid-fields' };
    }
  }
  // Base order is not causal information; normalize it before comparing exact retries.
  for (const key of keys) (fields[key] as { bases: string[] }).bases.sort();
  input.lifecycleBase.sort();
  const operation = input as unknown as TaskOperation;
  return { kind: 'valid', operation, canonical: canonicalValue(operation) };
}

export function compareOperationClocks(a: TaskOperation, b: TaskOperation): -1 | 0 | 1 {
  return compareHybridClocks(a.clock, b.clock);
}

// Used for JSON value equality, not as a numeric or locale-dependent sort order.
export function canonicalValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalValue).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalValue(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function nonblank(value: unknown): value is string { return typeof value === 'string' && /\S/.test(value); }
function isUuid(value: unknown): value is string { return typeof value === 'string' && uuidPattern.test(value); }
function positiveInteger(value: unknown): value is number { return Number.isSafeInteger(value) && (value as number) > 0; }
function validInstant(value: unknown): value is string {
  if (typeof value !== 'string' || !instantPattern.test(value) || !Number.isFinite(Date.parse(value))) return false;
  return new Date(value).toISOString() === value;
}
function validClock(value: unknown, deviceId: string): boolean {
  return parseHybridClock(value)?.deviceId === deviceId;
}
function validBases(value: unknown, opId: string): value is string[] {
  return Array.isArray(value) && value.every(id => isUuid(id) && id !== opId) && new Set(value).size === value.length;
}
function validFieldValue(field: TaskField, value: unknown): boolean {
  switch (field) {
    case 'title': case 'category': return nonblank(value);
    case 'moduleId': return value === null || nonblank(value);
    case 'status': return isTaskStatus(value);
    case 'deadline': return value === null || isConsistentDeadline(value);
  }
}
