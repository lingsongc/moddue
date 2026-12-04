import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorTaskOperation, captureTaskPatch, createAuthoringState, recoverAuthoringState, restoreAuthoringState, type AuthoringSnapshot } from '../../src/sync/taskAuthoring';
import { compareHybridClocks } from '../../src/sync/hybridClock';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { create, patch, raw, time, uuid, values } from './fixtures';
import { createRequest, localIdentity as identity } from './metadataFixtures';
import { createMetadataStore } from './metadataSimulation';

const earlier = '2020-01-01T00:00:00.000Z';

test('JSON restart restores detached state and continues clocks under backwards wall time', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  const first = await store.submit(identity, createRequest(), time);
  const restarted = store.restart(identity);
  assert.notEqual(restarted, store.restart(identity));
  assert.deepEqual(restarted, store.restart(identity));
  const patch = captureTaskPatch(restarted, uuid(11), 'task', { title: 'Restarted' });
  const second = await store.submit(identity, patch, earlier);
  assert.equal(JSON.parse(second).seq, 2);
  assert.equal(compareHybridClocks(JSON.parse(second).clock, JSON.parse(first).clock), 1);
  assert.equal(readTaskProjection(store.restart(identity).sync, 'task').task?.title, 'Restarted');
  assert.deepEqual(store.restart(identity).outboxIds, [uuid(10), uuid(11)]);
  assert.throws(() => store.initialise(identity), /stream-exists/);
  assert.throws(() => store.restart({ ...identity, generation: 99 }), /recovery-required/);
});

test('precommit/full-storage failure changes no bytes and consumes no sequence', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  const before = store.readImage(identity);
  await assert.rejects(store.submit(identity, createRequest(), time, 'before-commit'), /before-commit/);
  assert.equal(store.readImage(identity), before);
  assert.equal(store.restart(identity).lastSeq, 0);
  assert.equal(JSON.parse(await store.submit(identity, createRequest(), time)).seq, 1);
});

test('lost acknowledgement followed by restart and background delivery reuses the original patch and bases', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  await store.submit(identity, createRequest(), time);
  const request = captureTaskPatch(store.restart(identity), uuid(11), 'task', { title: 'Chosen' });
  await assert.rejects(store.submit(identity, request, time, 'after-commit'), /after-commit/);
  const committed = store.restart(identity).receipts[1].raw;
  await store.receive(identity, raw(create(30, values, 'remote')), time);
  assert.equal(await store.submit(identity, request, earlier), committed);
  assert.deepEqual(store.restart(identity).outboxIds, [uuid(10), uuid(11)]);
  assert.equal(store.restart(identity).lastSeq, 2);
  assert.deepEqual(JSON.parse(committed).fields.title.bases, [uuid(10)]);
});

test('remote commits and duplicate receipt survive restart without consuming local sequence', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  const message = raw(create()); const before = store.readImage(identity);
  await assert.rejects(store.receive(identity, message, time, 'before-commit'), /before-commit/);
  assert.equal(store.readImage(identity), before);
  await assert.rejects(store.receive(identity, message, time, 'after-commit'), /after-commit/);
  const committed = store.readImage(identity);
  const clock = store.restart(identity).lastClock!;
  await store.receive(identity, message, time);
  assert.equal(store.readImage(identity), committed);
  assert.equal(store.restart(identity).lastSeq, 0);
  const authored = await store.submit(identity, createRequest(10, 'local'), earlier);
  assert.equal(compareHybridClocks(JSON.parse(authored).clock, clock), 1);
});

test('two stale tabs use a shared allocator and duplicate requests remain one operation', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  await store.submit(identity, createRequest(), time);
  const a = captureTaskPatch(store.restart(identity), uuid(11), 'task', { title: 'A' });
  const b = captureTaskPatch(store.restart(identity), uuid(12), 'task', { status: 'done' });
  const results = await Promise.allSettled([
    store.submit(identity, createRequest(20, 'failed'), time, 'before-commit'),
    store.submit(identity, a, time), store.submit(identity, b, time), store.submit(identity, a, time),
  ]);
  assert.deepEqual(results.map(x => x.status), ['rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
  assert.equal(store.restart(identity).lastSeq, 3);
  assert.deepEqual(store.restart(identity).receipts.map(x => JSON.parse(x.raw).seq), [1, 2, 3]);
  assert.deepEqual(store.restart(identity).outboxIds, [uuid(10), uuid(11), uuid(12)]);
});

test('overflow during receive fails atomically and leaves existing data readable', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  await store.submit(identity, createRequest(), time);
  const before = store.readImage(identity);
  const remote = create(50, values, 'future');
  remote.clock = `2099-01-01T00:00:00.000Z/${Number.MAX_SAFE_INTEGER}/${remote.deviceId}`;
  await assert.rejects(store.receive(identity, raw(remote), time), /clock-exhausted/);
  assert.equal(store.readImage(identity), before);
  assert.equal(readTaskProjection(store.restart(identity).sync, 'task').task?.title, 'Tutorial');
});

test('complete retained history repairs missing allocator metadata and ignores remote sequence values', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  for (let i = 10; i < 13; i++) await store.submit(identity, createRequest(i, `task-${i}`), time);
  await store.receive(identity, raw(create(500, values, 'remote')), time);
  const snapshot = JSON.parse(store.readImage(identity)!);
  delete snapshot.state.lastSeq; delete snapshot.state.lastClock;
  assert.throws(() => restoreAuthoringState(snapshot, identity), /recovery-required/);
  const repaired = recoverAuthoringState(snapshot, identity);
  assert.equal(repaired.lastSeq, 3);
  const next = authorTaskOperation(repaired, createRequest(13, 'next'), earlier);
  assert.equal(JSON.parse(next.raw).seq, 4);
  assert.equal(compareHybridClocks(JSON.parse(next.raw).clock, store.restart(identity).lastClock!), 1);
  assert.equal('lastSeq' in snapshot.state, false);
  const behind = JSON.parse(store.readImage(identity)!); behind.state.lastSeq = 1; behind.state.lastClock = `${earlier}/0/${identity.deviceId}`;
  assert.throws(() => restoreAuthoringState(behind, identity), /recovery-required/);
  assert.equal(recoverAuthoringState(behind, identity).lastSeq, 3);
});

test('receive-only repair preserves observation clocks and late collision evidence', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  await store.receive(identity, raw(create()), time);
  await store.receive(identity, raw(create(1, { ...values, title: 'Collision' })), time);
  const intact = store.restart(identity);
  const snapshot = JSON.parse(store.readImage(identity)!);
  delete snapshot.state.lastClock; delete snapshot.state.lastSeq;
  const repaired = recoverAuthoringState(snapshot, identity);
  assert.equal(repaired.lastSeq, 0);
  assert.equal(repaired.lastClock, intact.lastClock);
  const next = authorTaskOperation(repaired, createRequest(10, 'local'), earlier);
  assert.equal(JSON.parse(next.raw).seq, 1);
});

test('unprovable or contradictory snapshots are rejected without mutating retained images', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  for (let i = 10; i < 13; i++) await store.submit(identity, createRequest(i, `task-${i}`), time);
  await store.receive(identity, raw(create(50, values, 'remote')), time);
  const image = store.readImage(identity)!;
  const mutations: ((snapshot: any) => void)[] = [
    s => { s.completeHistory = false; },
    s => { s.state.sync.operations.splice(1, 1); },
    s => { s.state.sync.operations.find((o: any) => o.opId === uuid(11)).seq = 1; },
    s => { s.state.identity.generation = 2; },
    s => { s.state.receipts[0].request.entityId = 'wrong'; },
    s => { s.state.receipts.pop(); },
    s => { s.state.observedRemoteIds = []; },
    s => { s.state.clockObservations = []; },
    s => { s.state.outboxIds = []; },
    s => { s.state.sync.scope.appDataId = 'wrong'; },
    s => { s.state.sync.invalid = [{ raw: '{', reason: 'forged' }]; },
  ];
  for (const mutate of mutations) {
    const snapshot = JSON.parse(image); mutate(snapshot);
    const before = JSON.stringify(snapshot);
    assert.throws(() => recoverAuthoringState(snapshot, identity), /recovery-required/);
    assert.equal(JSON.stringify(snapshot), before);
  }
  assert.throws(() => recoverAuthoringState({ ...JSON.parse(image), version: 2 }, identity), /unsupported-snapshot/);
  assert.throws(() => recoverAuthoringState({}, identity), /recovery-required/);
  assert.equal(store.readImage(identity), image);
});

test('fresh empty snapshot restores but a new stream cannot mask a damaged existing stream', () => {
  const snapshot: AuthoringSnapshot = { version: 1, completeHistory: true, state: createAuthoringState(identity) };
  assert.equal(restoreAuthoringState(snapshot, identity).lastClock, null);
  assert.throws(() => restoreAuthoringState({ ...snapshot, state: {} }, identity), /recovery-required/);
});

test('repair refuses missing observation evidence after late collision blocks the observed remote operation', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  const remote = create(1); remote.clock = `2099-01-01T00:00:00.000Z/0/${remote.deviceId}`;
  await store.receive(identity, raw(remote), time);
  await store.receive(identity, raw({ ...remote, fields: { ...remote.fields, title: { value: 'Collision', bases: [] } } }), time);
  const snapshot = JSON.parse(store.readImage(identity)!);
  delete snapshot.state.lastSeq; delete snapshot.state.lastClock;
  snapshot.state.observedRemoteIds = []; snapshot.state.clockObservations = [];
  const before = JSON.stringify(snapshot);
  assert.throws(() => recoverAuthoringState(snapshot, identity), /recovery-required/);
  assert.equal(JSON.stringify(snapshot), before);
});

test('intact restore keeps known blocked unobserved input but conservative repair cannot prove its observation history', async () => {
  const store = createMetadataStore(); store.initialise(identity);
  await store.submit(identity, createRequest(), time);
  await store.receive(identity, raw(create(33, values, 'another-task')), time);
  await store.receive(identity, raw(patch(34, { title: 'Blocked' }, [uuid(33)], uuid(10))), time);
  const restored = store.restart(identity);
  assert.ok(readTaskProjection(restored.sync, 'task').blockedIds.includes(uuid(34)));
  assert.ok(!restored.observedRemoteIds.includes(uuid(34)));
  const snapshot = JSON.parse(store.readImage(identity)!);
  delete snapshot.state.lastSeq; delete snapshot.state.lastClock;
  assert.throws(() => recoverAuthoringState(snapshot, identity), /recovery-required/);
});
