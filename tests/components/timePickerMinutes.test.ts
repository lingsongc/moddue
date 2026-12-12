import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { minuteOptions, stepMinute, wheelChoice } from '../../src/shared/components/Fields/timePickerMinutes';

test('the default minute choices include every minute', () => {
  assert.deepEqual(minuteOptions(), Array.from({ length: 60 }, (_, minute) => minute));
});

test('configured intervals offer quarter-hour and five-minute choices', () => {
  assert.deepEqual(minuteOptions(15), [0, 15, 30, 45]);
  assert.deepEqual(minuteOptions(5), [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
});

test('unsupported minute intervals safely fall back to one-minute choices', () => {
  for (const step of [0, -1, 1.5, 7, 61, NaN, Infinity]) assert.deepEqual(minuteOptions(step), minuteOptions());
  assert.deepEqual(minuteOptions(60), [0]);
});


test('minute arrows add or subtract the interval without snapping typed minutes', () => {
  assert.equal(stepMinute(0, 1, 15), 15);
  assert.equal(stepMinute(30, -1, 15), 15);
  assert.equal(stepMinute(7, 1, 15), 22);
  assert.equal(stepMinute(7, -1, 15), 52);
});

test('minute arrows wrap within the hour and retain one-minute defaults', () => {
  assert.equal(stepMinute(45, 1, 15), 0);
  assert.equal(stepMinute(0, -1, 15), 45);
  assert.equal(stepMinute(59, 1), 0);
  assert.equal(stepMinute(0, -1), 59);
  assert.equal(stepMinute(7, 1, 7), 8);
});

test('a wheel steps through its choices and wraps at both ends', () => {
  const quarters = minuteOptions(15);
  assert.equal(wheelChoice(quarters, 15, 1), 30);
  assert.equal(wheelChoice(quarters, 45, 1), 0);
  assert.equal(wheelChoice(quarters, 0, -1), 45);
  assert.equal(wheelChoice(quarters, 30, 5), 45);
  assert.equal(wheelChoice(quarters, 30, -5), 15);
});

test('a typed time between wheel choices rests on, and steps from, the preceding choice', () => {
  const quarters = minuteOptions(15);
  assert.equal(wheelChoice(quarters, 7), 0);
  assert.equal(wheelChoice(quarters, 52), 45);
  assert.equal(wheelChoice(quarters, 7, 1), 15);
  assert.equal(wheelChoice(quarters, 7, -1), 45);
});
