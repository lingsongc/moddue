import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureTaskPatch, type TaskEditRequest } from '../../src/sync/taskAuthoring';
import { compareHybridClocks } from '../../src/sync/hybridClock';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { create, raw, time, uuid, values } from './fixtures';
import { createRequest } from './metadataFixtures';
import { createMetadataSimulation, createMetadataStore, type Fault } from './metadataSimulation';
import { permutations, random, replicas, shuffled } from './simulation';

const future = '2030-01-01T00:00:00.000Z';
const earlier = '2020-01-01T00:00:00.000Z';

test('offline work survives restart and skewed concurrent titles retain the expected alternative', async () => {
  const sim = createMetadataSimulation();
  const root = await sim.submit('a', createRequest(), time);
  for (const replica of replicas) await sim.receive(replica, root, time);
  const a = captureTaskPatch(sim.restart('a'), uuid(11), 'task', { title: 'Phone' });
  const b = captureTaskPatch(sim.restart('b'), uuid(12), 'task', { title: 'Laptop' });
  const phone = await sim.submit('a', a, time); sim.restart('a');
  const laptop = await sim.submit('b', b, future); sim.restart('b');
  for (const replica of replicas) for (const message of [laptop, phone, laptop]) await sim.receive(replica, message, earlier);
  for (const replica of replicas) {
    const state = sim.restart(replica), field = readTaskProjection(state.sync, 'task').fields.title!;
    assert.equal(field.value, 'Laptop'); assert.deepEqual(field.alternatives, ['Phone']);
    assert.deepEqual(field.headIds, [uuid(11), uuid(12)]);
  }
  const state = sim.restart('c');
  const next = await sim.submit('c', captureTaskPatch(state, uuid(13), 'task', { status: 'done' }), earlier);
  assert.equal(compareHybridClocks(JSON.parse(next).clock, JSON.parse(laptop).clock), 1);
  assert.equal(JSON.parse(next).seq, 1);
});

test('interrupted conflict resolution keeps its captured bases when an unseen edit arrives before retry', async () => {
  const sim = createMetadataSimulation();
  const root = await sim.submit('a', createRequest(), time);
  for (const r of replicas) await sim.receive(r, root, time);
  const a = await sim.submit('a', captureTaskPatch(sim.restart('a'), uuid(11), 'task', { title: 'A' }), time);
  const b = await sim.submit('b', captureTaskPatch(sim.restart('b'), uuid(12), 'task', { title: 'B' }), time);
  for (const message of [a, b]) await sim.receive('c', message, time);
  const request = captureTaskPatch(sim.restart('c'), uuid(13), 'task', { title: 'Chosen' });
  await assert.rejects(sim.submit('c', request, time, 'after-commit'), /after-commit/);
  const unseen = await sim.submit('b', captureTaskPatch(sim.restart('b'), uuid(14), 'task', { title: 'Unseen' }), time);
  await sim.receive('c', unseen, time);
  const resolution = await sim.submit('c', request, future);
  assert.deepEqual(JSON.parse(resolution).fields.title.bases, [uuid(11), uuid(12)]);
  for (const r of replicas) for (const message of [unseen, resolution, b, a]) await sim.receive(r, message, time);
  for (const r of replicas) {
    const field = readTaskProjection(sim.restart(r).sync, 'task').fields.title!;
    assert.equal(field.value, 'Chosen'); assert.deepEqual(field.alternatives, ['Unseen']);
    assert.deepEqual(field.headIds, [uuid(13), uuid(14)]);
  }
  assert.equal(sim.restart('c').lastSeq, 1);
});

test('dataset and generation switching resumes old streams and isolates future clocks', async () => {
  const store = createMetadataStore();
  const a = { appDataId: 'A', generation: 1, deviceId: uuid(901) };
  const b = { ...a, appDataId: 'B' }, next = { ...a, generation: 2 };
  for (const identity of [a, b, next]) store.initialise(identity);
  await store.submit(a, createRequest(), time);
  const far = create(50, values, 'remote'); far.appDataId = 'A'; far.clock = `${future}/0/${far.deviceId}`;
  await store.receive(a, raw(far), time);
  const aClock = store.restart(a).lastClock;
  for (const identity of [b, next]) {
    await store.receive(identity, raw(far), time);
    assert.equal(store.restart(identity).lastClock, null);
    const operation = JSON.parse(await store.submit(identity, createRequest(), time));
    assert.equal(operation.seq, 1); assert.equal(operation.clock, `${time}/0/${identity.deviceId}`);
  }
  assert.equal(store.restart(a).lastClock, aClock);
  assert.equal(JSON.parse(await store.submit(a, createRequest(11, 'second'), earlier)).seq, 2);
  const reinstall = { ...a, deviceId: uuid(999) }; store.initialise(reinstall);
  assert.equal(JSON.parse(await store.submit(reinstall, createRequest(12, 'new-install'), time)).seq, 1);
});

test('all 24 recipient delivery orders converge around duplicate receipts and restart', async () => {
  for (const order of permutations([0, 1, 2, 3])) {
    const sim = createMetadataSimulation();
    const root = await sim.submit('a', createRequest(), time);
    for (const r of replicas) await sim.receive(r, root, time);
    const a = await sim.submit('a', captureTaskPatch(sim.restart('a'), uuid(11), 'task', { title: 'A' }), time);
    const b = await sim.submit('b', captureTaskPatch(sim.restart('b'), uuid(12), 'task', { title: 'B' }), time);
    await sim.receive('c', a, time); await sim.receive('c', b, time);
    const resolution = await sim.submit('c', captureTaskPatch(sim.restart('c'), uuid(13), 'task', { title: 'Chosen' }), time);
    const messages = [root, a, b, resolution];
    for (const r of replicas) for (const index of [order[0], ...order, order[3]]) {
      sim.restart(r); await sim.receive(r, messages[index], time); sim.restart(r);
    }
    for (const r of replicas) {
      const field = readTaskProjection(sim.restart(r).sync, 'task').fields.title!;
      assert.equal(field.value, 'Chosen'); assert.deepEqual(field.headIds, [uuid(13)]); assert.equal(field.conflicted, false);
    }
  }
});

for (let seed = 1; seed <= 20; seed++) test(`generated metadata/restart schedule seed ${seed}`, async () => {
  const sim = createMetadataSimulation(), next = random(seed), messages: string[] = [];
  const committedRequests = new Map<string, string>();
  const fault = (): Fault | undefined => { const n = next(); return n < .12 ? 'before-commit' : n < .24 ? 'after-commit' : undefined; };
  const wall = () => new Date(Date.parse(time) + (Math.floor(next() * 10) - 5) * 86_400_000).toISOString();
  try {
    for (let i = 0; i < 2; i++) {
      messages.push(await sim.submit('a', createRequest(10 + i, `task-${i}`), time));
    }
    for (const r of replicas) for (const message of messages) await sim.receive(r, message, wall());
    for (let i = 0; i < 30; i++) {
      const r = replicas[Math.floor(next() * 3)], entityId = `task-${Math.floor(next() * 2)}`;
      const previous = sim.restart(r), previousBytes = JSON.stringify(previous);
      const changes = next() < .5 ? { title: `Title-${i}` } : { status: next() < .5 ? 'done' as const : 'pending' as const };
      const request = captureTaskPatch(previous, uuid(100 + i), entityId, changes);
      const requestBytes = JSON.stringify(request), clock = wall(), failure = fault();
      let message: string;
      try { message = await sim.submit(r, request, clock, failure); }
      catch (error) { assert.match(String(error), new RegExp(failure!)); sim.restart(r); message = await sim.submit(r, request, clock); }
      assert.equal(JSON.stringify(request), requestBytes);
      assert.equal(JSON.stringify(previous), previousBytes);
      const op = JSON.parse(message);
      assert.equal(op.seq, previous.lastSeq + 1);
      assert.equal(compareHybridClocks(op.clock, previous.lastClock!), 1);
      assert.deepEqual(op.fields, request.kind === 'patch' ? request.fields : null);
      committedRequests.set(request.opId, requestBytes); messages.push(message);
      for (let j = 0; j < 2; j++) {
        const target = replicas[Math.floor(next() * 3)], delayed = messages[Math.floor(next() * messages.length)];
        const before = sim.restart(target).lastClock;
        await sim.receive(target, delayed, wall());
        const after = sim.restart(target).lastClock;
        if (before && after) assert.ok(compareHybridClocks(after, before) >= 0);
      }
      if (next() < .5) sim.restart(r);
    }
    for (const r of replicas) for (const message of shuffled(messages, next)) {
      const failure = fault(), clock = wall();
      try { await sim.receive(r, message, clock, failure); }
      catch (error) { assert.match(String(error), new RegExp(failure!)); sim.restart(r); await sim.receive(r, message, clock); }
      if (next() < .2) await sim.receive(r, message, clock);
    }
    const reference = [0, 1].map(i => readTaskProjection(sim.restart('a').sync, `task-${i}`));
    for (const r of replicas) {
      const state = sim.restart(r);
      assert.deepEqual([0, 1].map(i => readTaskProjection(state.sync, `task-${i}`)), reference);
      assert.equal(state.sync.operations.length, 32);
      const own = state.sync.operations.filter(op => op.deviceId === sim.identities[r].deviceId).sort((a, b) => a.seq - b.seq);
      assert.deepEqual(own.map(op => op.seq), Array.from({ length: own.length }, (_, i) => i + 1));
      assert.equal(new Set(own.map(op => op.seq)).size, own.length);
      assert.deepEqual(state.outboxIds, own.map(op => op.opId));
      for (const receipt of state.receipts) if (committedRequests.has(receipt.request.opId)) {
        assert.deepEqual(receipt.request, JSON.parse(committedRequests.get(receipt.request.opId)!));
      }
    }
  } catch (error) { throw new Error(`seed=${seed}\n${sim.trace.join('\n')}`, { cause: error }); }
});
