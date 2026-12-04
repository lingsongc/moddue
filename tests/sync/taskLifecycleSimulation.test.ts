import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureTaskLifecycle, captureTaskPatch } from '../../src/sync/taskAuthoring';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { create, lifecycle, patch, raw, time, uuid } from './fixtures';
import { createRequest, localIdentity } from './metadataFixtures';
import { createMetadataSimulation, createMetadataStore } from './metadataSimulation';
import { createSimulation, deliver, permutations, random, replicas, shuffled } from './simulation';

const histories = [
  { name: 'delete edit restore', ops: [create(), lifecycle(2, 'delete'), patch(3, { title: 'Offline' }), lifecycle(4, 'restore', [uuid(2)])],
    state: 'live', heads: [uuid(4)], title: 'Offline' },
  { name: 'two deletes partial restore', ops: [create(), lifecycle(2, 'delete'), lifecycle(3, 'delete'), lifecycle(4, 'restore', [uuid(2)])],
    state: 'deleted', heads: [uuid(3), uuid(4)], title: 'Tutorial' },
] as const;

for (const history of histories) test(`all 24 recipient permutations with duplicates: ${history.name}`, () => {
  const schedules = permutations(history.ops.map(raw));
  assert.equal(schedules.length, 24);
  for (let i = 0; i < schedules.length; i++) {
    let sim = createSimulation([]);
    for (let r = 0; r < replicas.length; r++) {
      const order = schedules[(i + r) % schedules.length];
      for (const message of [order[0], ...order, order[3]]) sim = deliver(sim, replicas[r], message);
      const view = readTaskProjection(sim.replicas[replicas[r]], 'task');
      assert.equal(view.lifecycle.state, history.state);
      assert.deepEqual(view.lifecycle.headIds, history.heads);
      assert.equal((view.task ?? view.deletedTask)?.title, history.title);
      assert.equal(view.task === null, history.state === 'deleted');
      assert.equal(view.deletedTask === null, history.state === 'live');
      assert.equal(view.isTrusted, true);
    }
    assert.deepEqual(readTaskProjection(sim.replicas.a, 'task'), readTaskProjection(sim.replicas.b, 'task'));
    assert.deepEqual(readTaskProjection(sim.replicas.a, 'task'), readTaskProjection(sim.replicas.c, 'task'));
  }
});

for (const kind of ['delete', 'restore'] as const) test(`${kind} survives failed commit, lost acknowledgement and restart`, async () => {
  const store = createMetadataStore(); store.initialise(localIdentity);
  await store.submit(localIdentity, createRequest(), time);
  if (kind === 'restore') {
    const request = captureTaskLifecycle(store.restart(localIdentity), uuid(11), 'task', 'delete');
    await store.submit(localIdentity, request, time);
  }
  const state = store.restart(localIdentity);
  const request = captureTaskLifecycle(state, uuid(12), 'task', kind);
  const before = store.readImage(localIdentity);
  await assert.rejects(store.submit(localIdentity, request, time, 'before-commit'), /before-commit/);
  assert.equal(store.readImage(localIdentity), before);
  await assert.rejects(store.submit(localIdentity, request, time, 'after-commit'), /after-commit/);
  const restarted = store.restart(localIdentity);
  const committed = restarted.receipts.at(-1)!.raw;
  assert.equal(restarted.lastSeq, state.lastSeq + 1);
  await store.receive(localIdentity, raw(patch(50, { title: 'Late' }, [uuid(10)], uuid(10))), time);
  assert.equal(await store.submit(localIdentity, request, '2020-01-01T00:00:00.000Z'), committed);
  const final = store.restart(localIdentity);
  assert.equal(final.lastSeq, restarted.lastSeq);
  assert.deepEqual(final.outboxIds, restarted.outboxIds);
  assert.equal(readTaskProjection(final.sync, 'task').lifecycle.state, kind === 'delete' ? 'deleted' : 'live');
  assert.equal((readTaskProjection(final.sync, 'task').task ?? readTaskProjection(final.sync, 'task').deletedTask)?.title, 'Late');
  assert.deepEqual(JSON.parse(committed).lifecycleBase, request.lifecycleBase);
});

test('stale simulated writers share an allocator and a committed patch still retries after deletion', async () => {
  const store = createMetadataStore(); store.initialise(localIdentity);
  await store.submit(localIdentity, createRequest(), time);
  const a = store.restart(localIdentity), b = store.restart(localIdentity);
  const draft = captureTaskPatch(a, uuid(11), 'task', { title: 'Saved' });
  const deletion = captureTaskLifecycle(b, uuid(12), 'task', 'delete');
  const [saved, removed] = await Promise.all([
    store.submit(localIdentity, draft, time), store.submit(localIdentity, deletion, time),
  ]);
  assert.deepEqual([JSON.parse(saved).seq, JSON.parse(removed).seq], [2, 3]);
  assert.equal(await store.submit(localIdentity, draft, time), saved);
  assert.equal(store.restart(localIdentity).lastSeq, 3);
  assert.equal(readTaskProjection(store.restart(localIdentity).sync, 'task').deletedTask?.title, 'Saved');
});

test('offline title conflicts survive concurrent restores and unseen deletion on three replicas', async () => {
  const sim = createMetadataSimulation();
  const c = await sim.submit('a', createRequest(), time);
  await sim.receive('b', c, time); await sim.receive('c', c, time);
  const phone = await sim.submit('b', captureTaskPatch(sim.restart('b'), uuid(20), 'task', { title: 'Phone' }), time);
  const tablet = await sim.submit('c', captureTaskPatch(sim.restart('c'), uuid(30), 'task', { title: 'Tablet' }), time);
  const d = await sim.submit('a', captureTaskLifecycle(sim.restart('a'), uuid(11), 'task', 'delete'), time);
  await sim.receive('b', d, time);
  const ra = await sim.submit('a', captureTaskLifecycle(sim.restart('a'), uuid(12), 'task', 'restore'), time);
  const rb = await sim.submit('b', captureTaskLifecycle(sim.restart('b'), uuid(21), 'task', 'restore'), time);
  const dc = await sim.submit('c', captureTaskLifecycle(sim.restart('c'), uuid(31), 'task', 'delete'), time);
  for (const replica of replicas) for (const message of [rb, phone, ra, dc, tablet, d, c]) await sim.receive(replica, message, time);
  for (const replica of replicas) {
    const view = readTaskProjection(sim.restart(replica).sync, 'task');
    assert.equal(view.task, null); assert.equal(view.fields.title?.conflicted, true);
    assert.equal(view.deletedTask?.title, 'Tablet');
    assert.deepEqual(view.fields.title?.alternatives, ['Phone']);
    assert.deepEqual(view.lifecycle.headIds, [uuid(12), uuid(21), uuid(31)]);
  }
  const restore = await sim.submit('a', captureTaskLifecycle(sim.restart('a'), uuid(13), 'task', 'restore'), time);
  for (const replica of replicas) await sim.receive(replica, restore, time);
  const expected = readTaskProjection(sim.restart('a').sync, 'task');
  assert.equal(expected.task?.title, 'Tablet'); assert.equal(expected.deletedTask, null);
  assert.equal(expected.fields.title?.conflicted, true);
  for (const replica of replicas) assert.deepEqual(readTaskProjection(sim.restart(replica).sync, 'task'), expected);
});

for (let seed = 1; seed <= 20; seed++) test(`generated lifecycle delivery and restart seed ${seed}`, async () => {
  const next = random(seed), sim = createMetadataSimulation(), messages: string[] = [];
  const clocks = ['2026-12-04T10:00:00.000Z', '2020-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z'];
  for (const [n, entityId] of [[10, 'task'], [11, 'second']] as const) {
    const message = await sim.submit('a', createRequest(n, entityId), time); messages.push(message);
    await sim.receive('b', message, time); await sim.receive('c', message, time);
  }
  try {
    for (let step = 0; step < 30; step++) {
      const replica = replicas[Math.floor(next() * 3)], entityId = next() < 0.5 ? 'task' : 'second';
      const state = sim.restart(replica), view = readTaskProjection(state.sync, entityId), id = uuid(100 + step);
      const choice = next();
      const request = view.lifecycle.state === 'deleted'
        ? captureTaskLifecycle(state, id, entityId, 'restore')
        : choice < 0.35 ? captureTaskLifecycle(state, id, entityId, 'delete')
          : captureTaskPatch(state, id, entityId, { title: `seed ${seed} step ${step}` });
      messages.push(await sim.submit(replica, request, clocks[step % clocks.length]));
      for (let delivery = 0; delivery < 2; delivery++) {
        await sim.receive(replicas[Math.floor(next() * 3)], messages[Math.floor(next() * messages.length)], clocks[step % clocks.length]);
      }
      sim.restart(replica);
    }
    for (const replica of replicas) for (const message of shuffled([...messages, ...messages.slice(0, 3)], next)) await sim.receive(replica, message, time);
    for (const entityId of ['task', 'second']) {
      const expected = readTaskProjection(sim.restart('a').sync, entityId);
      assert.equal(expected.isTrusted, true);
      assert.equal(Number(expected.task !== null) + Number(expected.deletedTask !== null), 1);
      for (const replica of replicas) assert.deepEqual(readTaskProjection(sim.restart(replica).sync, entityId), expected);
    }
  } catch (error) {
    assert.fail(`seed ${seed}: ${String(error)}\n${sim.trace.join('\n')}`);
  }
});
