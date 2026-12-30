import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterPenUse, createTouchGuard, doFingersDraw } from '../../src/shared/features/pdf/fingerDrawing';

test('fingers draw until a pen is first used, and again once asked to', () => {
  assert.equal(doFingersDraw('auto'), true);
  const afterPen = afterPenUse('auto');
  assert.equal(doFingersDraw(afterPen), false);
  assert.equal(doFingersDraw(afterPenUse(afterPen)), false);
  assert.equal(doFingersDraw('on'), true);
  assert.equal(doFingersDraw(afterPenUse('on')), true, 'using the pen again keeps the choice');
});

const touch = (id: number) => ({ id, type: 'touch' });
const pen = { id: 99, type: 'pen' };

test('a pen press cancels the touches already down, and touches are ignored while it writes and just after', () => {
  let time = 1000;
  const guard = createTouchGuard(() => time);
  assert.deepEqual(guard.down(touch(1)), { ignore: false, cancel: [] });
  assert.deepEqual(guard.down(touch(2)), { ignore: false, cancel: [] });
  assert.deepEqual(guard.down(pen), { ignore: false, cancel: [1, 2] });
  assert.equal(guard.move(touch(1)).ignore, true, 'a cancelled touch stays ignored');
  assert.equal(guard.down(touch(3)).ignore, true);
  assert.equal(guard.move(pen).ignore, false);
  guard.up(pen);
  time += 300;
  assert.equal(guard.down(touch(4)).ignore, true);
  time += 200;
  assert.equal(guard.down(touch(5)).ignore, false);
  assert.equal(guard.move(touch(4)).ignore, true, 'a resting palm stays ignored until it lifts');
  assert.equal(guard.up(touch(4)).ignore, true);
  assert.equal(guard.down(touch(4)).ignore, false);
});

test('a finger lifted before the pen comes down is not cancelled again', () => {
  const guard = createTouchGuard(() => 0);
  guard.down(touch(1)); guard.up(touch(1));
  assert.deepEqual(guard.down(pen).cancel, []);
});

test('a mouse changes nothing', () => {
  const guard = createTouchGuard(() => 0);
  guard.down(touch(1));
  assert.deepEqual(guard.down({ id: 5, type: 'mouse' }), { ignore: false, cancel: [] });
  assert.equal(guard.move(touch(1)).ignore, false);
});
