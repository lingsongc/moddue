import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { createEventWhen, eventRecordSchema, eventWhenEntry, EventWhenError } from '../../src/shared/features/events/domain/event';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';

const zone = 'Asia/Singapore';
const when = (startDate: string, endDate: string, startTime: string | null = null, endTime: string | null = null, timezone = zone) =>
  createEventWhen({ startDate, endDate, startTime, endTime }, timezone);
const problem = (run: () => unknown) => {
  try { run(); } catch (error) { if (error instanceof EventWhenError) return error.problem; throw error; }
  return null;
};

test('an event without times is a full day and keeps its dates', () => {
  assert.deepEqual(when('2026-06-12', '2026-06-14'), { allDay: true, startDate: '2026-06-12', endDate: '2026-06-14' });
});

test('a timed event keeps what was entered, its timezone and the matching instants', () => {
  const value = when('2026-06-12', '2026-06-14', '14:00', '16:00');
  assert.deepEqual(value, { allDay: false, start: createDeadline('2026-06-12', '14:00', zone), end: createDeadline('2026-06-14', '16:00', zone) });
});

test('a single-day event ending at 00:00 ends at midnight that night', () => {
  const value = when('2026-06-12', '2026-06-12', '22:00', '00:00');
  assert.equal(value.allDay === false && value.end.enteredDate, '2026-06-13');
  const whole = when('2026-06-12', '2026-06-12', '00:00', '00:00');
  assert.equal(whole.allDay === false && whole.end.enteredDate, '2026-06-13');
});

test('an event over several days ending at 00:00 ends as its last date starts', () => {
  const value = when('2026-06-12', '2026-06-14', '22:00', '00:00');
  assert.equal(value.allDay === false && value.end.enteredDate, '2026-06-14');
});

test('an event reports which field to correct', () => {
  assert.deepEqual(problem(() => when('2026-06-12', '2026-06-12', '14:00', null)), { field: 'endTime', reason: 'required' });
  assert.deepEqual(problem(() => when('2026-06-12', '2026-06-12', null, '14:00')), { field: 'startTime', reason: 'required' });
  assert.deepEqual(problem(() => when('2026-06-12', '2026-06-12', '14:00', '14:00')), { field: 'endTime', reason: 'order' });
  assert.deepEqual(problem(() => when('2026-06-14', '2026-06-12')), { field: 'dates', reason: 'order' });
  assert.deepEqual(problem(() => when('1999-12-31', '2026-06-12')), { field: 'dates', reason: 'invalid' });
  assert.deepEqual(problem(() => when('2026-03-29', '2026-03-29', '01:30', '04:00', 'Europe/London')), { field: 'startTime', reason: 'nonexistent' });
  assert.deepEqual(problem(() => when('2026-10-25', '2026-10-25', '00:30', '01:30', 'Europe/London')), { field: 'endTime', reason: 'ambiguous' });
});

test('editing an event starts from what was entered, and saving that again gives the same event', () => {
  for (const [startDate, endDate, startTime, endTime] of [['2026-06-12', '2026-06-14', null, null], ['2026-06-12', '2026-06-12', '22:00', '00:00'],
    ['2026-06-12', '2026-06-15', '14:00', '00:00'], ['2026-06-12', '2026-06-13', '22:00', '02:00'], ['2026-06-12', '2026-06-12', '00:00', '00:00']] as const) {
    const value = when(startDate, endDate, startTime, endTime);
    const entry = eventWhenEntry(value, zone);
    assert.deepEqual(entry, { startDate, endDate, startTime, endTime });
    assert.deepEqual(createEventWhen(entry, zone), value);
  }
});

test('a stored event must have possible dates that run forwards', () => {
  const record = (value: unknown) => ({ schemaVersion: 1, id: 'e', appDataId: 'data', title: 'Open day', moduleId: null, when: value });
  const valid = (value: unknown) => v.is(eventRecordSchema, record(value));
  const start = createDeadline('2026-06-12', '14:00', zone), end = createDeadline('2026-06-12', '16:00', zone);
  assert.equal(valid({ allDay: false, start, end }), true);
  assert.equal(valid({ allDay: false, start: end, end: start }), false);
  assert.equal(valid({ allDay: false, start, end: start }), false);
  assert.equal(valid({ allDay: true, startDate: '2026-06-12', endDate: '2026-06-12' }), true);
  assert.equal(valid({ allDay: true, startDate: '2026-06-13', endDate: '2026-06-12' }), false);
  assert.equal(valid({ allDay: true, startDate: '2026-02-30', endDate: '2026-03-02' }), false);
  assert.equal(valid({ allDay: true, startDate: '2026-06-12', endDate: '2026-06-12', start }), false);
  assert.equal(valid(null), false);
});
