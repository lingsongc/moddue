import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAutoSync } from '../../src/shared/sync/drive/autoSync';
import type { SyncState } from '../../src/shared/sync/drive/syncNow';

const done = (more = false): SyncState => ({ status: 'done', published: 0, received: 0, attention: 0, tooLarge: 0, more, local: { tasks: 0, events: 0, handbooks: 0 } });

// A Sync now stand-in whose runs finish only when the test releases them.
function fakeSync(results: SyncState[] = []) {
  let state: SyncState = { status: 'idle' };
  let pending: Promise<void> | null = null;
  const releases: (() => void)[] = [];
  let runs = 0;
  return {
    getState: () => state,
    sync() {
      pending ??= new Promise<void>(resolve => {
        runs += 1;
        state = { status: 'running' };
        releases.push(() => {
          state = results.shift() ?? done();
          pending = null;
          resolve();
        });
      });
      return pending;
    },
    get runs() { return runs; },
    async finish() {
      releases.shift()?.();
      await new Promise(resolve => setImmediate(resolve));
    },
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('a request runs one sync when sync is possible', async () => {
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => true });
  auto.request();
  assert.equal(sync.runs, 1);
  await sync.finish();
  assert.equal(sync.runs, 1);
});

test('no sync runs while disconnected, expired or offline', async () => {
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => false });
  auto.request();
  await settle();
  assert.equal(sync.runs, 0);
});

test('requests during a run fold into exactly one follow-up run', async () => {
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => true });
  auto.request();
  auto.request();
  auto.request();
  await sync.finish();
  assert.equal(sync.runs, 2);
  await sync.finish();
  assert.equal(sync.runs, 2);
});

test('a request while a manual Sync now is running syncs again after it', async () => {
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => true });
  void sync.sync();
  auto.request();
  await sync.finish();
  assert.equal(sync.runs, 2);
  await sync.finish();
});

test('a run that leaves more to sync is followed by another, but not forever', async () => {
  const sync = fakeSync(Array.from({ length: 20 }, () => done(true)));
  const auto = createAutoSync({ sync, canSync: () => true });
  auto.request();
  for (let i = 0; i < 20; i++) await sync.finish();
  assert.ok(sync.runs > 1);
  assert.ok(sync.runs < 20);
});

test('a failed run is not retried until the next request', async () => {
  const sync = fakeSync([{ status: 'error', message: 'offline' }]);
  const auto = createAutoSync({ sync, canSync: () => true });
  auto.request();
  await sync.finish();
  assert.equal(sync.runs, 1);
  auto.request();
  assert.equal(sync.runs, 2);
  await sync.finish();
});

test('losing access mid-run drops the follow-up', async () => {
  let allowed = true;
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => allowed });
  auto.request();
  auto.request();
  allowed = false;
  await sync.finish();
  assert.equal(sync.runs, 1);
});

test('saves in quick succession start one sync once they settle', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => true, saveDelay: 1_000 });
  auto.requestAfterSave();
  t.mock.timers.tick(600);
  auto.requestAfterSave();
  t.mock.timers.tick(600);
  assert.equal(sync.runs, 0);
  t.mock.timers.tick(400);
  assert.equal(sync.runs, 1);
  await sync.finish();
});

test('stopping cancels a sync waiting on recent saves and ignores later requests', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sync = fakeSync();
  const auto = createAutoSync({ sync, canSync: () => true, saveDelay: 1_000 });
  auto.requestAfterSave();
  auto.stop();
  t.mock.timers.tick(2_000);
  auto.request();
  assert.equal(sync.runs, 0);
});
