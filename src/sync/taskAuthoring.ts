import { compareHybridClocks, nextLocalClock, observeRemoteClock, parseHybridClock } from './hybridClock';
import { canonicalValue, decodeTaskOperation, taskFields, type TaskFields, type TaskOperation, type TaskValues } from './taskOperation';
import { createTaskSyncState, readTaskProjection, receiveTaskOperation, type TaskSyncState } from './taskSyncState';

export type StreamIdentity = { readonly deviceId: string; readonly appDataId: string; readonly generation: number };
export type TaskEditRequest = { readonly opId: string; readonly entityId: string } & (
  | { readonly kind: 'create'; readonly values: TaskValues }
  | { readonly kind: 'patch'; readonly lifecycleBase: readonly string[]; readonly fields: Partial<TaskFields> }
  | { readonly kind: 'delete' | 'restore'; readonly lifecycleBase: readonly string[] }
);
export type AuthoringState = {
  readonly identity: StreamIdentity;
  readonly sync: TaskSyncState;
  readonly lastSeq: number;
  readonly lastClock: string | null;
  readonly outboxIds: readonly string[];
  readonly receipts: readonly { readonly request: TaskEditRequest; readonly raw: string }[];
  readonly observedRemoteIds: readonly string[];
  readonly clockObservations: readonly { readonly opId: string; readonly remoteClock: string; readonly localClock: string }[];
};
export type AuthoringSnapshot = { readonly version: 1; readonly completeHistory: boolean; readonly state: AuthoringState };

export function createAuthoringState(identity: StreamIdentity): AuthoringState {
  if (parseHybridClock(`2000-01-01T00:00:00.000Z/0/${identity.deviceId}`) === null) throw new Error('device-mismatch');
  return freeze({ identity: { ...identity }, sync: createTaskSyncState({ appDataId: identity.appDataId, generation: identity.generation }),
    lastSeq: 0, lastClock: null, outboxIds: [], receipts: [], observedRemoteIds: [], clockObservations: [] });
}

export function captureTaskPatch(state: AuthoringState, opId: string, entityId: string, values: Partial<TaskValues>): Extract<TaskEditRequest, { kind: 'patch' }> {
  const view = readTaskProjection(state.sync, entityId);
  if (view.lifecycle.state === 'deleted') throw new Error('task-deleted');
  if (!view.task || view.blockedIds.length) throw new Error('invalid-request');
  const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, {
    value, bases: [...(view.fields[key as keyof TaskValues]?.headIds ?? [])],
  }])) as Partial<TaskFields>;
  return freeze(structuredClone({ opId, entityId, kind: 'patch', lifecycleBase: [...view.lifecycle.headIds], fields } as Extract<TaskEditRequest, { kind: 'patch' }>));
}

export function captureTaskLifecycle(state: AuthoringState, opId: string, entityId: string, kind: 'delete' | 'restore'): Extract<TaskEditRequest, { kind: 'delete' | 'restore' }> {
  const view = readTaskProjection(state.sync, entityId);
  if (view.blockedIds.length || view.lifecycle.state !== (kind === 'delete' ? 'live' : 'deleted')) throw new Error('invalid-request');
  return freeze({ opId, entityId, kind, lifecycleBase: [...view.lifecycle.headIds] });
}

export function authorTaskOperation(state: AuthoringState, request: TaskEditRequest, wallTime: string): { state: AuthoringState; raw: string } {
  const receipt = state.receipts.find(item => item.request.opId === request.opId);
  if (receipt) {
    const original = decodeTaskOperation(receipt.raw);
    if (original.kind !== 'valid') throw new Error('identity-recovery-required');
    const retry = buildOperation(state.identity, request, original.operation.seq, original.operation.clock, original.operation.editedAt);
    if (canonicalValue(retry) !== original.canonical) throw new Error('request-collision');
    return { state, raw: receipt.raw };
  }
  if (request.kind === 'patch') {
    const view = readTaskProjection(state.sync, request.entityId);
    if (view.lifecycle.state === 'deleted') throw new Error('task-deleted');
    if (!view.task || view.blockedIds.length) throw new Error('invalid-request');
  }
  if (!Number.isSafeInteger(state.lastSeq + 1) || state.lastSeq < 0) throw new Error('sequence-exhausted');
  const clock = nextLocalClock(state.lastClock, wallTime, state.identity.deviceId);
  const operation = buildOperation(state.identity, request, state.lastSeq + 1, clock, wallTime);
  if ([...state.sync.operations, ...state.sync.foreign].some(op => op.opId === request.opId)) throw new Error('request-collision');
  const raw = JSON.stringify(operation);
  const sync = receiveTaskOperation(state.sync, raw);
  const projection = readTaskProjection(sync, operation.entityId);
  if (projection.blockedIds.includes(operation.opId) || projection.pendingIds.includes(operation.opId)) throw new Error('invalid-request');
  return { raw, state: freeze({ ...state, sync, lastSeq: operation.seq, lastClock: clock,
    outboxIds: [...state.outboxIds, operation.opId],
    receipts: [...state.receipts, { request: requestFromOperation(operation), raw }] }) };
}

export function receiveAuthoredOperation(state: AuthoringState, raw: string, wallTime: string): AuthoringState {
  const decoded = decodeTaskOperation(raw);
  if (decoded.kind === 'valid' && decoded.operation.deviceId === state.identity.deviceId
    && decoded.operation.appDataId === state.identity.appDataId && decoded.operation.generation === state.identity.generation) {
    const receipt = state.receipts.find(item => item.request.opId === decoded.operation.opId);
    if (!receipt || canonicalValue(JSON.parse(receipt.raw)) !== decoded.canonical) throw new Error('identity-recovery-required');
  }
  const sync = receiveTaskOperation(state.sync, raw);
  if (sync === state.sync) return state;
  let lastClock = state.lastClock;
  const observed = new Set(state.observedRemoteIds);
  const clockObservations = [...state.clockObservations];
  for (const op of eligibleRemoteOperations(sync, state.identity.deviceId)) {
    if (observed.has(op.opId)) continue;
    lastClock = observeRemoteClock(lastClock, op.clock, wallTime, state.identity.deviceId);
    clockObservations.push({ opId: op.opId, remoteClock: op.clock, localClock: lastClock });
    observed.add(op.opId);
  }
  return freeze({ ...state, sync, lastClock, observedRemoteIds: [...observed].sort(), clockObservations });
}

function requestFromOperation(operation: TaskOperation): TaskEditRequest {
  const identity = { opId: operation.opId, entityId: operation.entityId };
  return operation.kind === 'create'
    ? { ...identity, kind: 'create', values: Object.fromEntries(taskFields.map(key => [key, operation.fields[key].value])) as TaskValues }
    : operation.kind === 'patch'
      ? { ...identity, kind: 'patch', lifecycleBase: operation.lifecycleBase, fields: operation.fields }
      : { ...identity, kind: operation.kind, lifecycleBase: operation.lifecycleBase };
}

function eligibleRemoteOperations(sync: TaskSyncState, localDeviceId: string): readonly TaskOperation[] {
  const blocked = new Set<string>();
  for (const id of new Set(sync.operations.map(op => op.entityId))) {
    for (const opId of readTaskProjection(sync, id).blockedIds) blocked.add(opId);
  }
  return sync.operations.filter(op => op.deviceId !== localDeviceId && !blocked.has(op.opId));
}

function buildOperation(identity: StreamIdentity, request: TaskEditRequest, seq: number, clock: string, editedAt: string): TaskOperation {
  try {
    const keys = Object.keys(request).sort();
    const expected = request.kind === 'create' ? ['entityId', 'kind', 'opId', 'values']
      : request.kind === 'patch' ? ['entityId', 'fields', 'kind', 'lifecycleBase', 'opId']
        : ['entityId', 'kind', 'lifecycleBase', 'opId'];
    if (canonicalValue(keys) !== canonicalValue(expected)) throw new Error();
    const fields = request.kind === 'create'
      ? Object.fromEntries(Object.entries(request.values).map(([key, value]) => [key, { value, bases: [] }])) : request.kind === 'patch' ? request.fields : {};
    const result = decodeTaskOperation(JSON.stringify({ schemaVersion: 1, ...identity, opId: request.opId, entityId: request.entityId,
      seq, clock, editedAt, entityType: 'task', kind: request.kind, lifecycleBase: request.kind === 'create' ? [] : request.lifecycleBase, fields }));
    if (result.kind !== 'valid') throw new Error();
    return result.operation;
  } catch { throw new Error('invalid-request'); }
}

export function restoreAuthoringState(snapshot: unknown, identity: StreamIdentity): AuthoringState {
  return readSnapshot(snapshot, identity, false);
}

export function recoverAuthoringState(snapshot: unknown, identity: StreamIdentity): AuthoringState {
  return readSnapshot(snapshot, identity, true);
}

function readSnapshot(snapshot: unknown, identity: StreamIdentity, repair: boolean): AuthoringState {
  if (isObject(snapshot) && 'version' in snapshot && snapshot.version !== 1) throw new Error('unsupported-snapshot');
  try {
    if (!isObject(snapshot) || snapshot.version !== 1 || snapshot.completeHistory !== true || !isObject(snapshot.state)) throw new Error();
    const state = snapshot.state;
    const initial = createAuthoringState(identity);
    if (canonicalValue(state.identity) !== canonicalValue(identity) || !isObject(state.sync)) throw new Error();
    const sync = rebuildSync(state.sync, initial.sync);
    const local = sync.operations.filter(op => op.deviceId === identity.deviceId).sort((a, b) => a.seq - b.seq);
    if (local.some((op, i) => op.seq !== i + 1 || (i > 0 && compareHybridClocks(op.clock, local[i - 1].clock) <= 0))) throw new Error();
    if (!Array.isArray(state.receipts) || state.receipts.length !== local.length) throw new Error();
    const receipts = state.receipts.map((item: unknown, index: number) => {
      if (!isObject(item) || typeof item.raw !== 'string' || !isObject(item.request)) throw new Error();
      const decoded = decodeTaskOperation(item.raw);
      if (decoded.kind !== 'valid' || decoded.canonical !== canonicalValue(local[index])) throw new Error();
      const request = item.request as TaskEditRequest;
      const rebuilt = buildOperation(identity, request, decoded.operation.seq, decoded.operation.clock, decoded.operation.editedAt);
      if (canonicalValue(rebuilt) !== decoded.canonical) throw new Error();
      return { request: requestFromOperation(decoded.operation), raw: item.raw };
    });
    const outboxIds = local.map(op => op.opId);
    if (canonicalValue(outboxIds) !== canonicalValue(state.outboxIds)) throw new Error();
    const observations = readObservations(state.clockObservations, sync, identity.deviceId);
    const observedRemoteIds = observations.map(item => item.opId).sort();
    // A blocked remote operation may have been observed before late invalidity.
    // Missing evidence cannot safely distinguish that from never observing it.
    const requiredObservations = repair ? sync.operations.filter(op => op.deviceId !== identity.deviceId)
      : eligibleRemoteOperations(sync, identity.deviceId);
    if (new Set(observedRemoteIds).size !== observedRemoteIds.length
      || canonicalValue(observedRemoteIds) !== canonicalValue(state.observedRemoteIds)
      || requiredObservations.some(op => !observedRemoteIds.includes(op.opId))) throw new Error();
    const evidence = [...local.map(op => op.clock), ...observations.map(item => item.localClock)]
      .sort(compareHybridClocks).at(-1) ?? null;
    const storedClock = parseHybridClock(state.lastClock);
    const usableClock = storedClock?.deviceId === identity.deviceId && (evidence === null
      || compareHybridClocks(state.lastClock as string, evidence) >= 0);
    if (!repair && (state.lastSeq !== local.length || (evidence === null ? state.lastClock !== null : !usableClock))) throw new Error();
    return freeze({ identity: initial.identity, sync, lastSeq: local.length,
      lastClock: usableClock ? state.lastClock as string : evidence, receipts, outboxIds,
      observedRemoteIds, clockObservations: observations });
  } catch { throw new Error('recovery-required'); }
}

function rebuildSync(input: Record<string, unknown>, initial: TaskSyncState): TaskSyncState {
  let sync = initial;
  if (!Array.isArray(input.operations) || !Array.isArray(input.foreign) || !Array.isArray(input.invalid)
    || !Array.isArray(input.unsupported)) throw new Error();
  for (const operation of [...input.operations, ...input.foreign]) {
    const raw = JSON.stringify(operation), result = decodeTaskOperation(raw);
    if (result.kind !== 'valid' || result.canonical !== canonicalValue(operation)) throw new Error();
    sync = receiveTaskOperation(sync, raw);
  }
  for (const diagnostic of [...input.invalid, ...input.unsupported]) {
    if (!isObject(diagnostic) || typeof diagnostic.raw !== 'string') throw new Error();
    sync = receiveTaskOperation(sync, diagnostic.raw);
  }
  if (canonicalValue(sync) !== canonicalValue(input)) throw new Error();
  return sync;
}

function readObservations(input: unknown, sync: TaskSyncState, deviceId: string): AuthoringState['clockObservations'] {
  if (!Array.isArray(input)) throw new Error();
  let previous: string | null = null;
  return input.map((item: unknown) => {
    if (!isObject(item) || typeof item.opId !== 'string' || typeof item.remoteClock !== 'string'
      || typeof item.localClock !== 'string' || parseHybridClock(item.localClock)?.deviceId !== deviceId
      || !sync.operations.some(op => op.opId === item.opId && op.deviceId !== deviceId && op.clock === item.remoteClock)
      || compareHybridClocks(item.localClock, item.remoteClock) <= 0
      || (previous && compareHybridClocks(item.localClock, previous) <= 0)) throw new Error();
    previous = item.localClock;
    return { opId: item.opId, remoteClock: item.remoteClock, localClock: item.localClock };
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
