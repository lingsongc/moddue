import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorTaskOperation, captureTaskPatch, createAuthoringState, receiveAuthoredOperation, type TaskEditRequest } from '../../src/sync/taskAuthoring';
import { compareHybridClocks } from '../../src/sync/hybridClock';
import { readTaskProjection } from '../../src/sync/taskSyncState';
import { create, patch, raw, time, uuid, values } from './fixtures';
import { localIdentity, createRequest } from './metadataFixtures';

test('authoring interleaved tasks shares gap-free sequence and preserves editedAt during rollback', () => {
  const first = authorTaskOperation(createAuthoringState(localIdentity), createRequest(), time);
  const second = authorTaskOperation(first.state, createRequest(11, 'other'), time);
  const request = captureTaskPatch(second.state, uuid(12), 'task', { title: 'Changed' });
  const third = authorTaskOperation(second.state, request, '2020-01-01T00:00:00.000Z');
  assert.deepEqual([first, second, third].map(x => JSON.parse(x.raw).seq), [1, 2, 3]);
  assert.equal(JSON.parse(third.raw).editedAt, '2020-01-01T00:00:00.000Z');
  assert.equal(compareHybridClocks(JSON.parse(third.raw).clock, JSON.parse(second.raw).clock), 1);
  assert.equal(readTaskProjection(third.state.sync, 'task').task?.title, 'Changed');
  assert.deepEqual(third.state.outboxIds, [uuid(10), uuid(11), uuid(12)]);
});

test('semantic retries preserve original metadata and reject changed requests under the same ID', () => {
  const request = createRequest();
  const first = authorTaskOperation(createAuthoringState(localIdentity), request, time);
  const remote = receiveAuthoredOperation(first.state, raw(create(20, values, 'remote')), time);
  const retry = authorTaskOperation(remote, structuredClone(request), '2030-01-01T00:00:00.000Z');
  assert.equal(retry.state, remote); assert.equal(retry.raw, first.raw);
  assert.throws(() => authorTaskOperation(remote, { ...request, entityId: 'different' }, time), /request-collision/);
  if (request.kind === 'create') request.values.title = 'Mutation';
  assert.equal(first.state.receipts[0].request.kind === 'create' && first.state.receipts[0].request.values.title, 'Tutorial');
  assert.equal(readTaskProjection(first.state.sync, 'task').task?.title, 'Tutorial');
});

test('captured conflict bases survive unseen delivery and reordered bases are the same request', () => {
  let state = receiveAuthoredOperation(createAuthoringState(localIdentity), raw(create()), time);
  state = receiveAuthoredOperation(state, raw(patch(2, { title: 'Phone' })), time);
  state = receiveAuthoredOperation(state, raw(patch(3, { title: 'Laptop' })), time);
  const request = captureTaskPatch(state, uuid(10), 'task', { title: 'Chosen' });
  state = receiveAuthoredOperation(state, raw(patch(4, { title: 'Unseen' })), time);
  const authored = authorTaskOperation(state, request, time);
  assert.deepEqual(JSON.parse(authored.raw).fields.title.bases, [uuid(2), uuid(3)]);
  assert.deepEqual(readTaskProjection(authored.state.sync, 'task').fields.title?.alternatives, ['Unseen']);
  const reordered = structuredClone(request);
  if (reordered.kind !== 'patch') assert.fail();
  reordered.fields.title = { value: 'Chosen', bases: [uuid(3), uuid(2)] };
  assert.equal(authorTaskOperation(authored.state, reordered, time).state, authored.state);
  reordered.fields.title.bases = [uuid(2)];
  assert.throws(() => authorTaskOperation(authored.state, reordered, time), /request-collision/);
});

test('invalid requests and exhausted sequence leave the original state unchanged', () => {
  const state = createAuthoringState(localIdentity);
  assert.throws(() => authorTaskOperation(state, { ...createRequest(), values: { ...values, title: '' } } as TaskEditRequest, time), /invalid-request/);
  assert.throws(() => authorTaskOperation({ ...state, lastSeq: Number.MAX_SAFE_INTEGER }, createRequest(), time), /sequence-exhausted/);
  assert.throws(() => captureTaskPatch(state, uuid(10), 'missing', { title: 'x' }), /invalid-request/);
  assert.equal(state.lastSeq, 0); assert.equal(state.lastClock, null); assert.deepEqual(state.outboxIds, []);
});

test('receive observes pending history once, consumes no local sequence and handles exact self echoes', () => {
  const state = createAuthoringState(localIdentity);
  const pending = receiveAuthoredOperation(state, raw(patch(2, { title: 'Pending' })), time);
  assert.deepEqual(pending.observedRemoteIds, [uuid(2)]);
  assert.equal(pending.lastSeq, 0); assert.deepEqual(pending.outboxIds, []);
  assert.equal(receiveAuthoredOperation(pending, raw(patch(2, { title: 'Pending' })), time), pending);
  const complete = receiveAuthoredOperation(pending, raw(create()), time);
  assert.deepEqual(complete.observedRemoteIds, [uuid(1), uuid(2)]);
  const local = authorTaskOperation(complete, createRequest(10, 'local'), time);
  assert.equal(receiveAuthoredOperation(local.state, local.raw, time), local.state);
  const impostor = { ...create(30, values, 'unknown-local'), deviceId: localIdentity.deviceId,
    clock: `${time}/30/${localIdentity.deviceId}` };
  assert.throws(() => receiveAuthoredOperation(local.state, raw(impostor), time), /identity-recovery-required/);
});

test('invalid, unsupported, foreign and known blocked operations do not advance HLC', () => {
  let state = receiveAuthoredOperation(createAuthoringState(localIdentity), raw(create()), time);
  const clock = state.lastClock;
  for (const input of ['{', raw({ ...create(20), schemaVersion: 2 }), raw({ ...create(21), appDataId: 'foreign' }),
    raw(patch(22, { title: 'bad reference' }, [uuid(1)], uuid(999)))]) {
    // The wrong lifecycle is only known invalid after its target arrives.
    if (input.includes(uuid(999))) continue;
    state = receiveAuthoredOperation(state, input, '2099-01-01T00:00:00.000Z');
    assert.equal(state.lastClock, clock);
  }
  const wrong = create(30, values, 'another-task');
  state = receiveAuthoredOperation(state, raw(wrong), time);
  const before = state.lastClock;
  state = receiveAuthoredOperation(state, raw(patch(31, { title: 'bad' }, [uuid(30)])), '2099-01-01T00:00:00.000Z');
  assert.equal(state.lastClock, before);
  assert.ok(!state.observedRemoteIds.includes(uuid(31)));
});

test('late causal invalidity and identity collisions never rewind an earlier observation', () => {
  let state = receiveAuthoredOperation(createAuthoringState(localIdentity), raw(patch(2, { title: 'Pending' })), time);
  const before = state.lastClock;
  state = receiveAuthoredOperation(state, raw(create(1, values, 'wrong-task')), time);
  assert.ok(readTaskProjection(state.sync, 'task').blockedIds.includes(uuid(2)));
  assert.equal(compareHybridClocks(state.lastClock!, before!), 1);
  const clock = state.lastClock;
  state = receiveAuthoredOperation(state, raw(create(1, { ...values, title: 'Collision' }, 'wrong-task')), time);
  assert.equal(state.lastClock, clock);
  assert.ok(state.sync.collisionIds.includes(uuid(1)));
});

test('device, dataset and generation scopes have independent allocators', () => {
  for (const identity of [localIdentity, { ...localIdentity, deviceId: uuid(902) },
    { ...localIdentity, appDataId: 'another' }, { ...localIdentity, generation: 2 }]) {
    const authored = authorTaskOperation(createAuthoringState(identity), createRequest(), time);
    assert.equal(JSON.parse(authored.raw).seq, 1);
    assert.equal(JSON.parse(authored.raw).clock, `${time}/0/${identity.deviceId}`);
  }
});

test('direct patch authoring requires an accepted create without banning pending remote ancestors', () => {
  const empty = createAuthoringState(localIdentity);
  const request: TaskEditRequest = { opId: uuid(10), entityId: 'task', kind: 'patch', lifecycleBase: [uuid(1)],
    fields: { title: { value: 'Orphan', bases: [uuid(1)] } } };
  assert.throws(() => authorTaskOperation(empty, request, time), /invalid-request/);
  assert.equal(empty.lastSeq, 0); assert.equal(empty.lastClock, null); assert.deepEqual(empty.outboxIds, []);
  let ready = receiveAuthoredOperation(empty, raw(create()), time);
  ready = receiveAuthoredOperation(ready, raw(patch(3, { title: 'Remote pending' }, [uuid(2)])), time);
  assert.ok(readTaskProjection(ready.sync, 'task').pendingIds.includes(uuid(3)));
  const accepted = authorTaskOperation(ready, request, time);
  assert.equal(accepted.state.lastSeq, 1);
  assert.equal(readTaskProjection(accepted.state.sync, 'task').task?.title, 'Orphan');
});
