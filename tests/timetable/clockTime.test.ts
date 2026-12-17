import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Time } from '@internationalized/date';
import { clockToMinutes, minutesToClock, minutesToTime, timeToClock, timeToMinutes } from '../../src/shared/time/clockTime';
import { parseRealDate } from '../../src/shared/time/realDate';

test('minutes and clock text round-trip across the day', () => {
  for (const minutes of [0, 5, 9 * 60, 12 * 60 + 30, 23 * 60 + 59]) assert.equal(clockToMinutes(minutesToClock(minutes)), minutes);
  assert.equal(minutesToClock(9 * 60 + 5), '09:05');
  assert.equal(clockToMinutes('00:00'), 0);
});

test('a picked time converts to clock text and minutes and back', () => {
  const time = new Time(7, 45);
  assert.equal(timeToClock(time), '07:45');
  assert.equal(timeToMinutes(time), 7 * 60 + 45);
  assert.equal(minutesToTime(timeToMinutes(time)).compare(time), 0);
});

test('only well-formed, real dates are read', () => {
  assert.equal(parseRealDate('2028-02-29')?.toString(), '2028-02-29');
  for (const text of ['2026-02-30', '2026-13-01', '2026-2-03', '03/02/2026', '']) assert.equal(parseRealDate(text), null, text);
});

test('24:00 is the end of the day', () => {
  assert.equal(minutesToClock(24 * 60), '24:00');
  assert.equal(clockToMinutes('24:00'), 24 * 60);
});
