import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createNoteSyncTimer } from '../../src/shared/features/notes/noteSyncTimer';

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let requests = 0;
  const timer = createNoteSyncTimer({ request: () => { requests++; }, idleMs: 60_000, maxWaitMs: 300_000 });
  return { timer, pass: (ms: number) => t.mock.timers.tick(ms), get requests() { return requests; } };
}

test('a run is asked for 60 seconds after typing stops', t => {
  const run = setup(t);
  run.timer.edited();
  run.pass(30_000);
  run.timer.edited();
  run.pass(59_999);
  assert.equal(run.requests, 0);
  run.pass(1);
  assert.equal(run.requests, 1);
  run.pass(600_000);
  assert.equal(run.requests, 1);
});

test('constant typing still asks after 5 minutes', t => {
  const run = setup(t);
  for (let second = 0; second < 299; second++) { run.timer.edited(); run.pass(1000); }
  assert.equal(run.requests, 0);
  run.timer.edited();
  run.pass(1000);
  assert.equal(run.requests, 1);
  for (let second = 0; second < 299; second++) { run.timer.edited(); run.pass(1000); }
  assert.equal(run.requests, 1);
});

test('typing that stops just after the 5 minutes is asked for again once it has stopped', t => {
  const run = setup(t);
  for (let second = 0; second < 300; second++) { run.timer.edited(); run.pass(1000); }
  assert.equal(run.requests, 1);
  run.pass(58_999);
  assert.equal(run.requests, 1);
  run.pass(1);
  assert.equal(run.requests, 2);
  run.pass(600_000);
  assert.equal(run.requests, 2);
});

test('nothing is asked for after it stops', t => {
  const run = setup(t);
  run.timer.edited();
  run.timer.stop();
  run.pass(600_000);
  assert.equal(run.requests, 0);
});
