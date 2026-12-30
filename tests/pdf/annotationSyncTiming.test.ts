import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createAnnotationSyncTimer } from '../../src/shared/features/account/annotationSyncTimer';

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let requests = 0;
  const page = { isHidden: false };
  const timer = createAnnotationSyncTimer({ request: () => { requests++; }, isHidden: () => page.isHidden });
  return { timer, page, pass: (ms: number) => t.mock.timers.tick(ms), get requests() { return requests; } };
}

test('drawing for a while asks once, after a minute without a save', t => {
  const run = setup(t);
  for (let stroke = 0; stroke < 10; stroke++) { run.timer.saved(); run.pass(10_000); }
  assert.equal(run.requests, 0);
  run.pass(50_000);
  assert.equal(run.requests, 1);
  run.pass(600_000);
  assert.equal(run.requests, 1);
});

test('drawing without a pause still asks after 5 minutes', t => {
  const run = setup(t);
  for (let stroke = 0; stroke < 30; stroke++) { run.timer.saved(); run.pass(10_000); }
  assert.equal(run.requests, 1);
});

test('closing the PDF asks at once, and not again later', t => {
  const run = setup(t);
  run.timer.saved();
  run.timer.left();
  assert.equal(run.requests, 1);
  run.pass(600_000);
  assert.equal(run.requests, 1);
});

test('closing or hiding asks for nothing when nothing changed, or when it was already asked for', t => {
  const run = setup(t);
  run.timer.left();
  assert.equal(run.requests, 0);
  run.timer.saved();
  run.pass(60_000);
  run.timer.left();
  assert.equal(run.requests, 1);
});

test('a stroke saved just after the app is hidden doesn’t wait for the pause', t => {
  const run = setup(t);
  run.timer.saved();
  run.page.isHidden = true;
  run.timer.left();
  run.timer.saved();
  assert.equal(run.requests, 2);
  run.pass(600_000);
  assert.equal(run.requests, 2);
});

test('nothing is asked for once stopped', t => {
  const run = setup(t);
  run.timer.saved();
  run.timer.stop();
  run.pass(600_000);
  assert.equal(run.requests, 0);
});
