import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventWhen, EventWhenError } from '../../src/shared/features/events/domain/event';
import { eventProblemText, readEventEntry } from '../../src/shared/features/events/eventEntry';

const dates = { start: '2026-06-12', end: '2026-06-13' };
const filled = { dates, hasTimes: true, startTime: '09:00', endTime: '10:00' };
const message = (input: Parameters<typeof readEventEntry>[0]) => {
  const read = readEventEntry(input);
  return 'problem' in read ? eventProblemText(read.problem) : null;
};

test('a half-typed field is reported before anything that is missing', () => {
  assert.equal(message({ ...filled, unfinished: 'dates', startTime: null }), 'Finish the start and end dates.');
  assert.equal(message({ ...filled, unfinished: 'startTime' }), 'Finish the start time.');
  assert.equal(message({ ...filled, unfinished: 'endTime' }), 'Finish the end time.');
});

test('missing dates and times are asked for in order', () => {
  assert.equal(message({ ...filled, dates: null }), 'Choose the event dates.');
  assert.equal(message({ ...filled, startTime: null, endTime: null }), 'Enter a start time.');
  assert.equal(message({ ...filled, endTime: null }), 'Enter an end time.');
});

test('a filled form reads as dates with times only while they are switched on', () => {
  assert.deepEqual(readEventEntry(filled), { entry: { startDate: '2026-06-12', endDate: '2026-06-13', startTime: '09:00', endTime: '10:00' } });
  assert.deepEqual(readEventEntry({ ...filled, hasTimes: false }), { entry: { startDate: '2026-06-12', endDate: '2026-06-13', startTime: null, endTime: null } });
});

test('an end before its start is explained', () => {
  for (const [entry, text] of [
    [{ startDate: '2026-06-13', endDate: '2026-06-12', startTime: null, endTime: null }, 'The end date must be on or after the start date.'],
    [{ startDate: '2026-06-12', endDate: '2026-06-12', startTime: '10:00', endTime: '09:00' }, 'The end must be after the start.'],
  ] as const) {
    assert.throws(() => createEventWhen(entry, 'UTC'), (error: unknown) => error instanceof EventWhenError && eventProblemText(error.problem) === text);
  }
});
