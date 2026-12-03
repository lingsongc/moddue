import { canonicalValue, decodeTaskOperation, type TaskOperation } from './taskOperation';
import { projectTask, type TaskProjection } from './taskProjection';

type Scope = { readonly appDataId: string; readonly generation: number };
type InputDiagnostic = { readonly raw: string; readonly reason: string };
export type TaskSyncState = {
  readonly scope: Scope;
  readonly operations: readonly TaskOperation[];
  readonly foreign: readonly TaskOperation[];
  readonly unsupported: readonly InputDiagnostic[];
  readonly invalid: readonly InputDiagnostic[];
  readonly collisionIds: readonly string[];
};

export function createTaskSyncState(scope: Scope): TaskSyncState {
  if (typeof scope.appDataId !== 'string' || !/\S/.test(scope.appDataId)
    || !Number.isSafeInteger(scope.generation) || scope.generation < 1) throw new Error('Invalid sync scope');
  return freeze({ scope: { ...scope }, operations: [], foreign: [], unsupported: [], invalid: [], collisionIds: [] });
}

export function receiveTaskOperation(state: TaskSyncState, raw: string): TaskSyncState {
  const result = decodeTaskOperation(raw);
  if (result.kind !== 'valid') {
    const diagnostics = state[result.kind];
    if (diagnostics.some(input => input.raw === raw && input.reason === result.reason)) return state;
    return freeze({ ...state, [result.kind]: [...diagnostics, { raw, reason: result.reason }]
      .sort((a, b) => a.raw < b.raw ? -1 : a.raw > b.raw ? 1 : 0) });
  }
  const all = [...state.operations, ...state.foreign];
  if (all.some(operation => canonicalValue(operation) === result.canonical)) return state;
  all.push(result.operation);
  all.sort((a, b) => {
    const left = canonicalValue(a); const right = canonicalValue(b);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const counts = new Map<string, number>();
  for (const operation of all) counts.set(operation.opId, (counts.get(operation.opId) ?? 0) + 1);
  const matchesScope = (operation: TaskOperation) => operation.appDataId === state.scope.appDataId
    && operation.generation === state.scope.generation;
  return freeze({ ...state, operations: all.filter(matchesScope), foreign: all.filter(operation => !matchesScope(operation)),
    collisionIds: [...counts].filter(([, count]) => count > 1).map(([id]) => id).sort() });
}

export function readTaskProjection(state: TaskSyncState, entityId: string): TaskProjection {
  // Foreign history is evidence for invalid cross-stream bases, never active task data.
  return projectTask([...state.operations, ...state.foreign], { ...state.scope, entityId }, new Set(state.collisionIds));
}

// Histories share old immutable nodes. Freezing prevents caller mutations from changing
// a previously accepted operation or a previous simulation snapshot through an alias.
function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
