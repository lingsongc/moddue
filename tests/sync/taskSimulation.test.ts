import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline } from '../../src/features/tasks/domain/task';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { decodeTaskOperation, type TaskValues } from '../../src/sync/taskOperation';
import { create, patch, raw, time, uuid, values } from './fixtures';
import { authorPatch, createSimulation, deliver, permutations, random, replicas, shuffled, type Simulation } from './simulation';

const metadata = (n: number, replica = 0) => ({ opId: uuid(n), deviceId: uuid(901 + replica), seq: n,
  clock: `${time}/${n}/${uuid(901 + replica)}`, editedAt: time });
const flush = (sim: Simulation, messages: readonly string[]) => replicas.reduce((current, replica) =>
  messages.reduce((state, message) => deliver(state, replica, message), current), sim);

test('three replicas preserve independent additions and combine independent field edits', () => {
  let sim = createSimulation([raw(create())]);
  const a = authorPatch(sim, 'a', 'task', { title: 'Phone' }, metadata(2)); sim = a.simulation;
  const b = authorPatch(sim, 'b', 'task', { status: 'done' }, metadata(3, 1)); sim = b.simulation;
  sim = deliver(sim, 'c', raw(create(4, { ...values, title: 'Other' }, 'other')));
  sim = flush(sim, [b.raw, a.raw, raw(create(4, { ...values, title: 'Other' }, 'other'))]);
  for (const replica of replicas) {
    assert.equal(readTaskProjection(sim.replicas[replica], 'task').task?.title, 'Phone');
    assert.equal(readTaskProjection(sim.replicas[replica], 'task').task?.status, 'done');
    assert.equal(readTaskProjection(sim.replicas[replica], 'other').task?.title, 'Other');
  }
});

test('editing a known conflict resolves its observed heads on every replica', () => {
  let sim = createSimulation([raw(create())]);
  const a = authorPatch(sim, 'a', 'task', { title: 'Phone' }, metadata(2));
  const b = authorPatch(a.simulation, 'b', 'task', { title: 'Laptop' }, metadata(3, 1));
  sim = flush(b.simulation, [a.raw, b.raw]);
  for (const replica of replicas) {
    const field = readTaskProjection(sim.replicas[replica], 'task').fields.title!;
    assert.equal(field.value, 'Laptop'); assert.deepEqual(field.alternatives, ['Phone']);
  }
  const resolved = authorPatch(sim, 'a', 'task', { title: 'Chosen' }, metadata(4));
  const operation = decodeTaskOperation(resolved.raw);
  assert.equal(operation.kind, 'valid');
  if (operation.kind === 'valid') assert.deepEqual(operation.operation.fields.title?.bases, [uuid(2), uuid(3)]);
  sim = flush(resolved.simulation, [resolved.raw]);
  for (const replica of replicas) {
    const field = readTaskProjection(sim.replicas[replica], 'task').fields.title!;
    assert.equal(field.value, 'Chosen'); assert.deepEqual(field.headIds, [uuid(4)]); assert.equal(field.conflicted, false);
  }
});

test('a third unseen edit remains a conflict and changing another field does not acknowledge it', () => {
  let sim = createSimulation([raw(create())]);
  const a = authorPatch(sim, 'a', 'task', { title: 'Phone' }, metadata(2));
  const b = authorPatch(a.simulation, 'b', 'task', { title: 'Laptop' }, metadata(3, 1));
  const c = authorPatch(b.simulation, 'c', 'task', { title: 'Tablet' }, metadata(4, 2));
  sim = deliver(c.simulation, 'a', b.raw);
  const resolved = authorPatch(sim, 'a', 'task', { title: 'Chosen' }, metadata(5));
  const operation = decodeTaskOperation(resolved.raw);
  if (operation.kind !== 'valid') assert.fail('Resolution is not a valid operation');
  assert.deepEqual(operation.operation.fields.title?.bases, [uuid(2), uuid(3)]);
  sim = flush(resolved.simulation, [a.raw, b.raw, c.raw, resolved.raw]);
  const unrelated = authorPatch(sim, 'b', 'task', { status: 'done' }, metadata(6, 1));
  sim = flush(unrelated.simulation, [unrelated.raw]);
  for (const replica of replicas) {
    const result = readTaskProjection(sim.replicas[replica], 'task');
    assert.equal(result.task?.title, 'Chosen'); assert.equal(result.task?.status, 'done');
    assert.deepEqual(result.fields.title?.headIds, [uuid(4), uuid(5)]);
    assert.deepEqual(result.fields.title?.alternatives, ['Tablet']);
    assert.equal(result.fields.title?.conflicted, true);
  }
  assert.deepEqual(operation.operation.fields.title?.bases, [uuid(2), uuid(3)]);
});

const histories = [
  { name: 'independent fields', operations: [create(), patch(2, { title: 'New' }), patch(3, { status: 'done' })], title: 'New', status: 'done', heads: [uuid(2)], alternatives: [] },
  { name: 'different concurrent values', operations: [create(), patch(2, { title: 'Phone' }), patch(3, { title: 'Laptop' })], title: 'Laptop', status: 'pending', heads: [uuid(2), uuid(3)], alternatives: ['Phone'] },
  { name: 'equal concurrent values', operations: [create(), patch(2, { title: 'Same' }), patch(3, { title: 'Same' })], title: 'Same', status: 'pending', heads: [uuid(2), uuid(3)], alternatives: [] },
  { name: 'resolution', operations: [create(), patch(2, { title: 'Phone' }), patch(3, { title: 'Laptop' }), patch(4, { title: 'Chosen' }, [uuid(2), uuid(3)])], title: 'Chosen', status: 'pending', heads: [uuid(4)], alternatives: [] },
];

for (const history of histories) test(`all bounded recipient delivery permutations: ${history.name}`, () => {
  const schedules = permutations(history.operations.map(raw));
  assert.equal(schedules.length, history.operations.length === 4 ? 24 : 6);
  for (let i = 0; i < schedules.length; i++) {
    let sim = createSimulation([]);
    for (let r = 0; r < replicas.length; r++) {
      const schedule = schedules[(i + r) % schedules.length];
      for (const message of [schedule[0], ...schedule, schedule[schedule.length - 1]]) sim = deliver(sim, replicas[r], message);
      const result = readTaskProjection(sim.replicas[replicas[r]], 'task');
      assert.equal(result.task?.title, history.title); assert.equal(result.task?.status, history.status);
      assert.deepEqual(result.fields.title?.headIds, history.heads);
      assert.deepEqual(result.fields.title?.alternatives, history.alternatives);
      assert.equal(result.fields.title?.conflicted, history.alternatives.length > 0);
      assert.equal(result.isTrusted, true);
    }
    assert.deepEqual(readTaskProjection(sim.replicas.a, 'task'), readTaskProjection(sim.replicas.c, 'task'));
  }
});

test('an author cannot invent a patch from a missing or blocked create', () => {
  assert.throws(() => authorPatch(createSimulation([]), 'a', 'task', { title: 'Bad' }, metadata(2)));
  const sim = createSimulation([raw(create()), raw(create(2))]);
  assert.throws(() => authorPatch(sim, 'a', 'task', { title: 'Bad' }, metadata(3)));
});

test('pending remote dependencies do not prevent editing a valid local task', () => {
  let sim = createSimulation([raw(create())]);
  sim = deliver(sim, 'a', raw(patch(3, { title: 'Remote' }, [uuid(2)])));
  const edited = authorPatch(sim, 'a', 'task', { status: 'done' }, metadata(4));
  const waiting = readTaskProjection(edited.simulation.replicas.a, 'task');
  assert.equal(waiting.task?.status, 'done');
  assert.deepEqual(waiting.pendingIds, [uuid(3)]);
  sim = deliver(edited.simulation, 'a', raw(patch(2, { title: 'Intermediate' })));
  assert.equal(readTaskProjection(sim.replicas.a, 'task').task?.title, 'Remote');
  assert.equal(readTaskProjection(sim.replicas.a, 'task').task?.status, 'done');
  assert.equal(readTaskProjection(sim.replicas.a, 'task').isTrusted, true);
});

const deadlines = [null, createDeadline('2026-11-23', '23:59', 'Asia/Singapore'), createDeadline('2026-11-24', '00:30', 'America/New_York')];
for (let seed = 1; seed <= 20; seed++) test(`generated three-replica delivery schedule seed ${seed}`, () => {
  const next = random(seed);
  const roots = [raw(create()), raw(create(2, values, 'second'))];
  let sim = createSimulation(roots);
  const messages: string[] = [];
  try {
    for (let step = 0; step < 30; step++) {
      const r = Math.floor(next() * 3); const replica = replicas[r];
      const entityId = next() < 0.5 ? 'task' : 'second';
      const field = Math.floor(next() * 3);
      const change: Partial<TaskValues> = field === 0 ? { title: `seed ${seed} step ${step}` }
        : field === 1 ? { status: next() < 0.5 ? 'done' : 'ongoing' } : { deadline: deadlines[Math.floor(next() * deadlines.length)] };
      const snapshot = sim.replicas[replica]; const before = JSON.stringify(snapshot);
      // Globally increasing fixture counters satisfy every observed causal relation;
      // this does not implement the production HLC authoring algorithm.
      const authored = authorPatch(sim, replica, entityId, change, metadata(seed * 100 + step + 10, r));
      sim = authored.simulation; messages.push(authored.raw);
      assert.equal(JSON.stringify(snapshot), before);
      for (let delivery = 0; delivery < 2; delivery++) {
        const message = messages[Math.floor(next() * messages.length)];
        const recipient = replicas[Math.floor(next() * 3)];
        sim = deliver(sim, recipient, message);
        if (next() < 0.4) sim = deliver(sim, recipient, message);
      }
    }
    for (const replica of replicas) for (const message of shuffled(messages, next)) sim = deliver(sim, replica, message);
    for (const entityId of ['task', 'second']) {
      const expected = readTaskProjection(sim.replicas.a, entityId);
      assert.equal(expected.isTrusted, true);
      if (expected.task?.deadline) assert.ok(deadlines.some(deadline => JSON.stringify(deadline) === JSON.stringify(expected.task!.deadline)));
      for (const replica of replicas) assert.deepEqual(readTaskProjection(sim.replicas[replica], entityId), expected);
    }
    for (const replica of replicas) {
      assert.equal(sim.replicas[replica].operations.length, 32);
      assert.equal(sim.replicas[replica].collisionIds.length, 0);
      const before = sim.replicas[replica];
      for (const message of messages) sim = deliver(sim, replica, message);
      assert.equal(sim.replicas[replica], before);
    }
  } catch (error) {
    throw new Error(`Seed ${seed}; action trace:\n${sim.trace.join('\n')}`, { cause: error });
  }
});
