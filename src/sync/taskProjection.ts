import type { TaskRecord } from '../features/tasks/domain/task';
import { canonicalValue, compareOperationClocks, taskFields, type TaskField, type TaskOperation, type TaskValues } from './taskOperation';

export type TaskIdentity = { appDataId: string; generation: number; entityId: string };
export type FieldProjection<T> = {
  value: T; winnerId: string; headIds: readonly string[]; alternatives: readonly T[]; conflicted: boolean;
};
export type TaskProjection = {
  task: TaskRecord | null;
  fields: Partial<{ [K in TaskField]: FieldProjection<TaskValues[K]> }>;
  pendingIds: readonly string[]; blockedIds: readonly string[]; isTrusted: boolean;
};

export function projectTask(operations: readonly TaskOperation[], identity: TaskIdentity, blockedOperationIds: ReadonlySet<string> = new Set()): TaskProjection {
  const { unique, blocked, pending } = analyzeHistory(operations, blockedOperationIds);
  const own = operations.filter(operation => sameIdentity(operation, identity));
  const ready = [...unique.values()].filter(operation => sameIdentity(operation, identity)
    && !blocked.has(operation.opId) && !pending.has(operation.opId));
  const result: TaskProjection = {
    task: null, fields: {},
    pendingIds: [...new Set(own.map(op => op.opId).filter(id => pending.has(id)))].sort(),
    blockedIds: [...new Set(own.map(op => op.opId).filter(id => blocked.has(id)))].sort(),
    isTrusted: own.length > 0 && own.every(op => !blocked.has(op.opId) && !pending.has(op.opId)),
  };
  if (!ready.some(operation => operation.kind === 'create')) return result;
  const fields = {
    title: projectField(ready, 'title'), moduleId: projectField(ready, 'moduleId'),
    category: projectField(ready, 'category'), status: projectField(ready, 'status'), deadline: projectField(ready, 'deadline'),
  };
  result.fields = fields;
  result.task = { schemaVersion: 1, id: identity.entityId, appDataId: identity.appDataId,
    title: fields.title.value, moduleId: fields.moduleId.value, category: fields.category.value,
    status: fields.status.value, deadline: fields.deadline.value };
  return structuredClone(result);
}

function projectField<K extends TaskField>(operations: readonly TaskOperation[], field: K): FieldProjection<TaskValues[K]> {
  const versions = operations.filter(operation => operation.fields[field] !== undefined);
  const byId = new Map(versions.map(operation => [operation.opId, operation]));
  const superseded = new Set<string>();
  const visit = (id: string) => {
    if (superseded.has(id)) return;
    superseded.add(id);
    for (const base of byId.get(id)?.fields[field]?.bases ?? []) visit(base);
  };
  for (const operation of versions) for (const base of operation.fields[field]!.bases) visit(base);
  const heads = versions.filter(operation => !superseded.has(operation.opId)).sort((a, b) =>
    compareOperationClocks(a, b) || (a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0));
  const winner = heads[heads.length - 1];
  const value = winner.fields[field]!.value as TaskValues[K];
  const alternatives = new Map<string, TaskValues[K]>();
  for (const head of heads) {
    const other = head.fields[field]!.value as TaskValues[K];
    if (canonicalValue(other) !== canonicalValue(value)) alternatives.set(canonicalValue(other), other);
  }
  return { value, winnerId: winner.opId, headIds: heads.map(head => head.opId).sort(),
    alternatives: [...alternatives].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, other]) => other),
    conflicted: alternatives.size > 0 };
}

// Recompute validity from all known variants: a late bad dependency must invalidate
// the same descendants regardless of which device happened to receive it first.
function analyzeHistory(operations: readonly TaskOperation[], blockedIds: ReadonlySet<string>) {
  const unique = new Map<string, TaskOperation>();
  const blocked = new Set(blockedIds);
  const pending = new Set<string>();
  const creates = new Map<string, Set<string>>();
  for (const operation of operations) {
    const previous = unique.get(operation.opId);
    if (previous && canonicalValue(previous) !== canonicalValue(operation)) blocked.add(operation.opId);
    unique.set(operation.opId, operation);
    if (operation.kind === 'create') {
      const key = canonicalValue([operation.appDataId, operation.generation, operation.entityId]);
      const roots = creates.get(key) ?? new Set<string>();
      roots.add(operation.opId); creates.set(key, roots);
    }
  }
  for (const roots of creates.values()) if (roots.size > 1) for (const id of roots) blocked.add(id);
  const dependencies = new Map<string, Set<string>>();
  for (const operation of operations) {
    const deps = dependencies.get(operation.opId) ?? new Set<string>();
    for (const id of operation.lifecycleBase) deps.add(id);
    for (const field of taskFields) for (const id of operation.fields[field]?.bases ?? []) deps.add(id);
    dependencies.set(operation.opId, deps);
    if (operation.kind === 'patch') {
      const root = unique.get(operation.lifecycleBase[0]);
      if (root && (root.kind !== 'create' || !sameIdentity(root, operation))) blocked.add(operation.opId);
      for (const field of taskFields) for (const id of operation.fields[field]?.bases ?? []) {
        const base = unique.get(id);
        if (base && (!sameIdentity(base, operation) || !base.fields[field]
          || (base.kind === 'create' ? base.opId !== operation.lifecycleBase[0]
            : base.lifecycleBase[0] !== operation.lifecycleBase[0]))) blocked.add(operation.opId);
      }
    }
    for (const id of deps) if (!unique.has(id) && !blocked.has(id)) pending.add(operation.opId);
  }
  markCycles(dependencies, blocked);
  // Dependency failure is transitive; invalid history takes precedence over missing history.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, deps] of dependencies) {
      if (!blocked.has(id) && [...deps].some(base => blocked.has(base))) { blocked.add(id); changed = true; }
      if (!pending.has(id) && [...deps].some(base => pending.has(base))) { pending.add(id); changed = true; }
    }
  }
  for (const id of blocked) pending.delete(id);
  return { unique, blocked, pending };
}

function markCycles(dependencies: ReadonlyMap<string, ReadonlySet<string>>, blocked: Set<string>): void {
  const finished = new Set<string>();
  const path: string[] = [];
  const active = new Set<string>();
  const visit = (id: string) => {
    if (active.has(id)) { for (const member of path.slice(path.indexOf(id))) blocked.add(member); return; }
    if (finished.has(id)) return;
    active.add(id); path.push(id);
    for (const base of dependencies.get(id) ?? []) visit(base);
    path.pop(); active.delete(id); finished.add(id);
  };
  for (const id of dependencies.keys()) visit(id);
}

function sameIdentity(a: TaskIdentity, b: TaskIdentity): boolean {
  return a.appDataId === b.appDataId && a.generation === b.generation && a.entityId === b.entityId;
}
