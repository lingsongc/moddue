import assert from 'node:assert/strict';
import { test } from 'node:test';
import { swipeOutcome } from '../../src/shared/gestures/verticalSwipe';

test('a long or quick swipe commits, while a short slow one or a cancelled touch does not', () => {
  const end = { distance: 0, velocity: 0, cancelled: false };
  assert.equal(swipeOutcome({ ...end, distance: -600 }), 'up');
  assert.equal(swipeOutcome({ ...end, distance: 100 }), 'down');
  assert.equal(swipeOutcome({ ...end, distance: -30, velocity: -1 }), 'up');
  assert.equal(swipeOutcome({ ...end, distance: -30 }), null);
  assert.equal(swipeOutcome({ ...end, distance: -600, cancelled: true }), null);
});

test('flicking back the other way before letting go keeps the current state', () => {
  assert.equal(swipeOutcome({ distance: -120, velocity: 1, cancelled: false }), null);
  assert.equal(swipeOutcome({ distance: -30, velocity: 1, cancelled: false }), null);
});
