import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runFinalSync } from '../../src/shared/features/account/finalSync';
import type { SyncState } from '../../src/shared/sync/drive/syncNow';

const done = (more = false): SyncState => ({ status: 'done', published: 0, received: 0, attention: 0, tooLarge: 0, more, local: { tasks: 0, events: 0, handbooks: 0 } });

// A Sync now stand-in that finishes each run with the next scripted state.
function fakeSync(results: SyncState[], initial: SyncState = { status: 'idle' }) {
  let state = initial;
  let runs = 0;
  return {
    getState: () => state,
    async syncAll() { runs += 1; state = results.shift() ?? done(); },
    get runs() { return runs; },
  };
}

test('a clean final sync allows disconnecting', async () => {
  const sync = fakeSync([done()]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 0, canSync: () => true }), { ok: true });
  assert.equal(sync.runs, 1);
});

test('pending uploads after the sync block a clean disconnect and report how many', async () => {
  const sync = fakeSync([done()]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 2, canSync: () => true }), { ok: false, pending: 2, reason: 'failed' });
});

test('a failed sync blocks a clean disconnect', async () => {
  const sync = fakeSync([{ status: 'error', message: 'offline' }]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 0, canSync: () => true }), { ok: false, pending: 0, reason: 'failed' });
});

test('a merge offer is not a clean final sync', async () => {
  const sync = fakeSync([{ status: 'merge-offer', claimId: 'c', local: { tasks: 1, events: 0, handbooks: 0 }, cloud: { tasks: 1, events: 0, handbooks: 0 } }]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 1, canSync: () => true }), { ok: false, pending: 1, reason: 'failed' });
});

test('a run that leaves more to sync is repeated before deciding', async () => {
  const sync = fakeSync([done(true), done(true), done()]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 0, canSync: () => true }), { ok: true });
  assert.equal(sync.runs, 3);
});

test('a run that never finishes catching up is reported as unfinished', async () => {
  const sync = fakeSync(Array.from({ length: 10 }, () => done(true)));
  const result = await runFinalSync({ sync, pendingUploads: async () => 0, canSync: () => true });
  assert.equal(result.ok, false);
  assert.ok(sync.runs < 10);
});

test('ended access asks to reconnect without running a sync', async () => {
  const sync = fakeSync([done()]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 3, canSync: () => false }), { ok: false, pending: 3, reason: 'reconnect' });
  assert.equal(sync.runs, 0);
});

test('a sync already running is joined and then judged on its result', async () => {
  let finish!: () => void;
  let state: SyncState = { status: 'running' };
  const running = new Promise<void>(resolve => { finish = () => { state = done(); resolve(); }; });
  const sync = { getState: () => state, syncAll: () => running };
  const result = runFinalSync({ sync, pendingUploads: async () => 1, canSync: () => true });
  finish();
  assert.deepEqual(await result, { ok: false, pending: 1, reason: 'failed' });
});

test('an unreadable pending count is never reported as a clean sync', async () => {
  const sync = fakeSync([done()]);
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => { throw new Error('closed'); }, canSync: () => true }),
    { ok: false, pending: 0, reason: 'failed' });
});

test('access ending during the final sync asks to reconnect', async () => {
  let allowed = true;
  const sync = { getState: () => ({ status: 'error', message: 'ended' }) as SyncState, async syncAll() { allowed = false; } };
  assert.deepEqual(await runFinalSync({ sync, pendingUploads: async () => 1, canSync: () => allowed }), { ok: false, pending: 1, reason: 'reconnect' });
});
