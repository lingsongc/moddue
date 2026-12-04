import type { TaskOperation, TaskValues } from '../../src/sync/taskOperation';

export const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
export const device = uuid(900);
export const time = '2026-11-22T09:15:03.120Z';
export const scope = { appDataId: 'dataset', generation: 1 };
export const identity = { ...scope, entityId: 'task' };
export const values: TaskValues = { title: 'Tutorial', moduleId: null, category: 'assignment', status: 'pending', deadline: null };

export function create(n = 1, taskValues: TaskValues = values, entityId = 'task'): Extract<TaskOperation, { kind: 'create' }> {
  return { schemaVersion: 1, opId: uuid(n), ...scope, deviceId: device, seq: n,
    clock: `${time}/${n}/${device}`, editedAt: time, entityType: 'task', entityId,
    kind: 'create', lifecycleBase: [], fields: {
      title: { value: taskValues.title, bases: [] }, moduleId: { value: taskValues.moduleId, bases: [] },
      category: { value: taskValues.category, bases: [] }, status: { value: taskValues.status, bases: [] },
      deadline: { value: structuredClone(taskValues.deadline), bases: [] },
    } };
}

export function patch(n: number, changes: Partial<TaskValues>, bases: string[] = [uuid(1)], root = uuid(1), entityId = 'task'): Extract<TaskOperation, { kind: 'patch' }> {
  return { ...create(n, values, entityId), kind: 'patch', lifecycleBase: [root],
    fields: Object.fromEntries(Object.entries(changes).map(([field, value]) => [field, { value: structuredClone(value), bases: [...bases] }])) } as Extract<TaskOperation, { kind: 'patch' }>;
}

export const raw = (operation: unknown) => JSON.stringify(operation);

export function lifecycle(n: number, kind: 'delete' | 'restore', bases = [uuid(1)], entityId = 'task'): Extract<TaskOperation, { kind: 'delete' | 'restore' }> {
  return { ...create(n, values, entityId), kind, lifecycleBase: [...bases], fields: {} };
}
