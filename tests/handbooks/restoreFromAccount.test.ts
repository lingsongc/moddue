import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SyncState } from '../../src/shared/sync/drive/syncNow';
import { restoreFromAccount } from '../../src/shared/features/handbooks/restoreFromAccount';

const done = (more: boolean): SyncState => ({ status: 'done', published: 0, received: 3, attention: 0, tooLarge: 0, more, local: { tasks: 0, events: 0, handbooks: 1 } });

function steps(states: SyncState[], opens: boolean, connected = true) {
  const calls: string[] = [];
  let index = 0;
  return {
    calls,
    connect: async () => { calls.push('connect'); },
    connected: () => connected,
    sync: async () => { calls.push('sync'); },
    syncState: () => states[Math.min(index++, states.length - 1)],
    openLatestHandbook: async () => { calls.push('open'); return opens; },
  };
}

test('restoring syncs until nothing is left, then opens the latest Handbook', async () => {
  const run = steps([done(true), done(true), done(false)], true);
  assert.deepEqual(await restoreFromAccount(run), { kind: 'opened' });
  assert.deepEqual(run.calls, ['connect', 'sync', 'sync', 'sync', 'open']);
});

test('an account without Handbooks continues to setup', async () => {
  assert.deepEqual(await restoreFromAccount(steps([done(false)], false)), { kind: 'empty' });
});

test('a cancelled connection or a failed sync opens nothing', async () => {
  const cancelled = steps([done(false)], true, false);
  assert.deepEqual(await restoreFromAccount(cancelled), { kind: 'not-connected' });
  assert.deepEqual(cancelled.calls, ['connect']);
  const failed = steps([{ status: 'error', message: 'You’re offline.' }], true);
  assert.deepEqual(await restoreFromAccount(failed), { kind: 'failed', message: 'You’re offline.' });
  assert.ok(!failed.calls.includes('open'));
});
