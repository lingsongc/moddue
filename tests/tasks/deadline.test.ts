import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { createDeadline, DeadlineTimeError, newTaskSchema } from '../../src/shared/features/tasks/domain/task';

test('a deadline converts the entered local time to the matching UTC instant', () => {
  assert.deepEqual(createDeadline('2026-11-17', '23:59', 'Asia/Singapore'), {
    instant: '2026-11-17T15:59:00Z',
    originalTimezone: 'Asia/Singapore',
    enteredDate: '2026-11-17',
    enteredTime: '23:59',
  });
});

test('an omitted time defaults to 23:59 in the entry timezone', () => {
  const deadline = createDeadline('2026-03-01', undefined, 'America/New_York');
  assert.equal(deadline.enteredTime, '23:59');
  assert.equal(deadline.instant, '2026-03-02T04:59:00Z', 'the UTC instant falls on the next calendar day');
});

test('a time skipped by a spring-forward clock change is rejected', () => {
  assert.throws(() => createDeadline('2026-03-08', '02:30', 'America/New_York'),
    (error: unknown) => error instanceof DeadlineTimeError && error.reason === 'nonexistent');
});

test('a time repeated by a fall-back clock change is rejected', () => {
  assert.throws(() => createDeadline('2026-11-01', '01:30', 'America/New_York'),
    (error: unknown) => error instanceof DeadlineTimeError && error.reason === 'ambiguous');
});

test('invalid dates, times and timezones are rejected', () => {
  assert.throws(() => createDeadline('2026-02-30', '12:00', 'Asia/Singapore'), /date/);
  assert.throws(() => createDeadline('2026-2-3', '12:00', 'Asia/Singapore'), /date/);
  assert.throws(() => createDeadline('2026-02-03', '24:00', 'Asia/Singapore'), /time/);
  assert.throws(() => createDeadline('2026-02-03', '12:00:30', 'Asia/Singapore'), /time/);
  assert.throws(() => createDeadline('2026-02-03', '12:00', 'Mars/Olympus'), /timezone/);
});

test('a new task is accepted only with a deadline whose instant matches its local date, time and zone', () => {
  const deadline = createDeadline('2026-11-17', '09:00', 'Asia/Singapore');
  const accepts = (value: unknown) => v.is(newTaskSchema, { id: 't1', title: 'Essay', moduleId: null, category: 'assignment', status: 'pending', deadline: value });
  assert.equal(accepts(deadline), true);
  assert.equal(accepts({ ...deadline, instant: '2026-11-17T09:00:00Z' }), false);
  assert.equal(accepts({ ...deadline, originalTimezone: 'Europe/London' }), false);
  assert.equal(accepts({ ...deadline, extra: true }), false);
});

test('an exam may store a start beside its end, and tasks saved without a start stay valid', () => {
  const start = createDeadline('2026-11-25', '09:00', 'Asia/Singapore');
  const end = createDeadline('2026-11-25', '11:00', 'Asia/Singapore');
  const accepts = (fields: object) => v.is(newTaskSchema, { id: 't1', title: 'CS2040S Final', moduleId: null, category: 'exam', status: 'pending', ...fields });
  assert.equal(accepts({ start, deadline: end }), true);
  assert.equal(accepts({ deadline: end }), true, 'an exam saved before exam times existed');
  assert.equal(accepts({ start: null, deadline: end }), true);
  assert.equal(accepts({ start: { ...start, instant: '2026-11-25T09:00:00Z' }, deadline: end }), false, 'the start must be a valid deadline value');
});
