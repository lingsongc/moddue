import { decodeTaskOperation, type TaskFields, type TaskValues } from '../../src/sync/taskOperation';
import { createTaskSyncState, readTaskProjection, receiveTaskOperation, type TaskSyncState } from '../../src/sync/taskSyncState';
import { scope } from './fixtures';

export type Replica = 'a' | 'b' | 'c';
export const replicas: readonly Replica[] = ['a', 'b', 'c'];
export type Simulation = { replicas: Record<Replica, TaskSyncState>; trace: readonly string[] };
export type Metadata = { opId: string; deviceId: string; seq: number; clock: string; editedAt: string };

export function createSimulation(initial: readonly string[]): Simulation {
  let sim: Simulation = { replicas: { a: createTaskSyncState(scope), b: createTaskSyncState(scope), c: createTaskSyncState(scope) }, trace: [] };
  for (const replica of replicas) for (const message of initial) sim = deliver(sim, replica, message);
  return sim;
}
export function deliver(sim: Simulation, replica: Replica, raw: string): Simulation {
  const decoded = decodeTaskOperation(raw);
  const label = decoded.kind === 'valid' ? decoded.operation.opId : `${decoded.kind}:${decoded.reason}`;
  return { replicas: { ...sim.replicas, [replica]: receiveTaskOperation(sim.replicas[replica], raw) },
    trace: [...sim.trace, `deliver ${replica} ${label}`] };
}
export function authorPatch(sim: Simulation, replica: Replica, entityId: string, values: Partial<TaskValues>, metadata: Metadata): { simulation: Simulation; raw: string } {
  const state = sim.replicas[replica];
  const view = readTaskProjection(state, entityId);
  // Missing remote ancestors do not block local work on the accepted projection.
  if (!view.task || view.blockedIds.length > 0) throw new Error('Cannot author from a missing or blocked task');
  const root = state.operations.find(operation => operation.kind === 'create' && operation.entityId === entityId)!;
  const fields = Object.fromEntries(Object.entries(values).map(([field, value]) => [field, {
    value, bases: [...view.fields[field as keyof TaskValues]!.headIds],
  }])) as Partial<TaskFields>;
  const raw = JSON.stringify({ schemaVersion: 1, ...metadata, ...state.scope, entityType: 'task', entityId,
    kind: 'patch', lifecycleBase: [root.opId], fields });
  const decoded = decodeTaskOperation(raw);
  if (decoded.kind !== 'valid') throw new Error(`Invalid authored patch: ${decoded.reason}`);
  const authored = { ...sim, trace: [...sim.trace, `author ${replica} ${metadata.opId} ${entityId} ${JSON.stringify(fields)}`] };
  return { simulation: deliver(authored, replica, raw), raw };
}

export function permutations<T>(items: readonly T[]): T[][] {
  return items.length === 0 ? [[]] : items.flatMap((item, index) =>
    permutations(items.filter((_, i) => i !== index)).map(rest => [item, ...rest]));
}

export function random(seed: number): () => number {
  let current = seed >>> 0;
  return () => { current = (Math.imul(current, 1664525) + 1013904223) >>> 0; return current / 0x100000000; };
}

export function shuffled<T>(items: readonly T[], next: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
