import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareHybridClocks, nextLocalClock, observeRemoteClock, parseHybridClock } from '../../src/sync/hybridClock';
import { uuid } from './fixtures';

const T = '2026-12-04T10:00:00.000Z';
const U = '2026-12-04T10:00:00.001Z';
const before = '2026-12-04T09:55:00.000Z';
const A = uuid(901), B = uuid(902);
const clock = (time: string, counter: number, device = A) => `${time}/${counter}/${device}`;

test('local clocks advance through repeated time and rollback, resetting only at a later wall time', () => {
  assert.equal(nextLocalClock(null, T, A), clock(T, 0));
  assert.equal(nextLocalClock(clock(T, 0), T, A), clock(T, 1));
  assert.equal(nextLocalClock(clock(T, 0), before, A), clock(T, 1));
  assert.equal(nextLocalClock(clock(T, 8), U, A), clock(U, 0));
});

test('receive covers every maximum-time branch and the next local edit exceeds the remote', () => {
  const cases: [string | null, string, string, string][] = [
    [clock(T, 2), clock(T, 5, B), T, clock(T, 6)],
    [clock(U, 2), clock(T, 5, B), T, clock(U, 3)],
    [clock(T, 2), clock(U, 5, B), T, clock(U, 6)],
    [clock(T, 2), clock(T, 5, B), U, clock(U, 0)],
    [null, clock(T, 5, B), T, clock(T, 6)],
    [null, clock(T, 5, B), U, clock(U, 0)],
  ];
  for (const [last, remote, wall, expected] of cases) {
    const received = observeRemoteClock(last, remote, wall, A);
    assert.equal(received, expected);
    assert.equal(compareHybridClocks(nextLocalClock(received, before, A), remote), 1);
  }
  assert.equal(observeRemoteClock(clock(T, 2, B), clock(T, 5), T, B), clock(T, 6, B));
});

test('clock parsing and tuple comparison preserve canonical wire rules', () => {
  assert.deepEqual(parseHybridClock(clock(T, 0)), { time: T, counter: 0, deviceId: A });
  assert.equal(compareHybridClocks(clock(T, 10), clock(T, 2)), 1);
  assert.equal(compareHybridClocks(clock(T, 2), clock(T, 2, B)), -1);
  assert.equal(compareHybridClocks(clock(U, 0), clock(T, 999)), 1);
  assert.equal(compareHybridClocks(clock(T, 2), clock(T, 2)), 0);
  for (const raw of [null, 1, `${T}/01/${A}`, `${T}/-1/${A}`, `${T}/9007199254740992/${A}`,
    `${T}/0/no-device`, `2026-02-30T10:00:00.000Z/0/${A}`, `${T.toLowerCase()}/0/${A}`]) {
    assert.equal(parseHybridClock(raw), null, String(raw));
  }
});

test('invalid inputs and counter exhaustion fail without synthesising time', () => {
  assert.throws(() => nextLocalClock(null, 'invalid', A), /invalid-wall-time/);
  assert.throws(() => nextLocalClock(null, T, 'invalid'), /device-mismatch/);
  assert.throws(() => nextLocalClock(clock(T, 0, B), T, A), /device-mismatch/);
  assert.throws(() => nextLocalClock('invalid', T, A), /invalid-clock/);
  assert.throws(() => observeRemoteClock(null, 'invalid', T, A), /invalid-clock/);
  assert.throws(() => compareHybridClocks('invalid', clock(T, 0)), /invalid-clock/);
  const max = clock(T, Number.MAX_SAFE_INTEGER);
  assert.throws(() => nextLocalClock(max, T, A), /clock-exhausted/);
  assert.throws(() => nextLocalClock(max, before, A), /clock-exhausted/);
  assert.throws(() => observeRemoteClock(null, clock(T, Number.MAX_SAFE_INTEGER, B), T, A), /clock-exhausted/);
  assert.equal(nextLocalClock(max, U, A), clock(U, 0));
});
