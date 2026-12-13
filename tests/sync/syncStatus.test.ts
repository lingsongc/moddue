import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSyncStatus, syncAnnouncement } from '../../src/shared/features/account/syncStatus';
import type { AccountState } from '../../src/shared/sync/google/accountConnection';
import type { SyncState } from '../../src/shared/sync/drive/syncNow';

const account = { sub: 'account-a', email: 'a@x.com' };
const done = (more = false): SyncState => ({ status: 'done', published: 1, received: 0, attention: 0, tooLarge: 0, more, local: { tasks: 1, events: 0, handbooks: 0 } });

function observable<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => value,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    set(next: T) { value = next; for (const listener of listeners) listener(); },
  };
}

function setup(options: { account?: AccountState; pending?: number | Error } = {}) {
  const accountState = observable<AccountState>(options.account ?? { status: 'connected', account });
  const syncState = observable<SyncState>({ status: 'idle' });
  const tasks = observable(0);
  let pending: number | Error = options.pending ?? 0;
  const status = createSyncStatus({
    account: accountState, sync: syncState,
    pendingUploads: async () => { if (pending instanceof Error) throw pending; return pending; },
    subscribeChanges: tasks.subscribe,
  });
  return {
    status, accountState, syncState,
    setPending(next: number | Error) { pending = next; },
    taskChanged() { tasks.set(tasks.getState() + 1); },
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('without a connected account the status is local mode', async () => {
  const { status } = setup({ account: { status: 'disconnected' } });
  await settle();
  assert.deepEqual(status.getState(), { kind: 'local' });
});

test('nothing is decided while the saved account is still loading', async () => {
  const { status } = setup({ account: { status: 'loading' } });
  await settle();
  assert.deepEqual(status.getState(), { kind: 'loading' });
});

test('a connected account with nothing waiting to upload is synced', async () => {
  const { status } = setup();
  await settle();
  assert.deepEqual(status.getState(), { kind: 'synced' });
});

test('a local save waiting to upload shows not synced until a sync sends it', async () => {
  const s = setup();
  await settle();
  s.setPending(1);
  s.taskChanged();
  await settle();
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'pending' });
  s.syncState.set({ status: 'running' });
  assert.deepEqual(s.status.getState(), { kind: 'syncing' });
  s.setPending(0);
  s.syncState.set(done());
  await settle();
  assert.deepEqual(s.status.getState(), { kind: 'synced' });
});

test('a run that leaves more to sync is not shown as synced', async () => {
  const s = setup();
  s.syncState.set(done(true));
  await settle();
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'pending' });
});

test('a failed sync shows not synced', async () => {
  const s = setup();
  s.syncState.set({ status: 'error', message: 'offline' });
  await settle();
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'failed' });
});

test('ended access asks to reconnect', async () => {
  const s = setup();
  await settle();
  s.accountState.set({ status: 'reconnect', account });
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'reconnect' });
});

test('an unreadable upload queue is never reported as synced', async () => {
  const { status } = setup({ pending: new Error('database closed') });
  await settle();
  assert.deepEqual(status.getState(), { kind: 'unsynced', reason: 'pending' });
});

test('listeners hear status changes but not repeats of the same status', async () => {
  const s = setup();
  await settle();
  let calls = 0;
  s.status.subscribe(() => { calls += 1; });
  s.taskChanged();
  await settle();
  assert.equal(calls, 0);
  s.syncState.set({ status: 'running' });
  assert.equal(calls, 1);
});

test('a merge offer or a pause shows not synced', async () => {
  const s = setup();
  s.syncState.set({ status: 'merge-offer', claimId: 'c', local: { tasks: 1, events: 0, handbooks: 0 }, cloud: { tasks: 1, events: 0, handbooks: 0 } });
  await settle();
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'pending' });
  s.syncState.set({ status: 'paused' });
  assert.deepEqual(s.status.getState(), { kind: 'unsynced', reason: 'pending' });
});

const failed = { kind: 'unsynced', reason: 'failed' } as const;
const reconnect = { kind: 'unsynced', reason: 'reconnect' } as const;
const pendingUpload = { kind: 'unsynced', reason: 'pending' } as const;

test('a sync that does not finish is announced', () => {
  assert.deepEqual(syncAnnouncement(null, failed), { message: 'Sync didn’t finish', announced: 'failed' });
});

test('losing Google access is announced', () => {
  assert.deepEqual(syncAnnouncement(null, reconnect), { message: 'Reconnect to sync', announced: 'reconnect' });
});

test('a problem is not announced again while retries keep failing', () => {
  assert.deepEqual(syncAnnouncement('failed', { kind: 'syncing' }), { message: null, announced: 'failed' });
  assert.deepEqual(syncAnnouncement('failed', pendingUpload), { message: null, announced: 'failed' });
  assert.deepEqual(syncAnnouncement('failed', failed), { message: null, announced: 'failed' });
});

test('a different problem is announced', () => {
  assert.deepEqual(syncAnnouncement('failed', reconnect), { message: 'Reconnect to sync', announced: 'reconnect' });
});

test('a problem is announced again after a sync succeeds', () => {
  assert.deepEqual(syncAnnouncement('failed', { kind: 'synced' }), { message: null, announced: null });
  assert.deepEqual(syncAnnouncement('reconnect', { kind: 'local' }), { message: null, announced: null });
});

test('routine sync changes are not announced', () => {
  assert.deepEqual(syncAnnouncement(null, pendingUpload), { message: null, announced: null });
  assert.deepEqual(syncAnnouncement(null, { kind: 'syncing' }), { message: null, announced: null });
});

test('the status shown when the app opens is not announced', () => {
  assert.deepEqual(syncAnnouncement('opening', { kind: 'loading' }), { message: null, announced: 'opening' });
  assert.deepEqual(syncAnnouncement('opening', reconnect), { message: null, announced: 'reconnect' });
  assert.deepEqual(syncAnnouncement('opening', { kind: 'synced' }), { message: null, announced: null });
});
