import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';
import { deadlineDisplay } from '../../src/shared/features/tasks/deadlineDisplay';

const timeZone = 'Asia/Singapore';
const now = new Date('2026-12-07T04:00:00Z'); // Mon 7 Dec 2026, 12:00 in Singapore
const deadline = (date: string, time = '23:59') => createDeadline(date, time, timeZone);

test('a task without a deadline shows no deadline', () => {
  assert.equal(deadlineDisplay(null, 'pending', { now, timeZone }), null);
});

test('a deadline more than three days away is upcoming', () => {
  const shown = deadlineDisplay(deadline('2026-12-18'), 'pending', { now, timeZone });
  assert.deepEqual(shown, { state: 'upcoming', stateLabel: 'Due', text: 'Fri 18 Dec, 23:59' });
});

test('a deadline within three days is due soon, up to exactly three days', () => {
  assert.equal(deadlineDisplay(deadline('2026-12-10', '12:00'), 'ongoing', { now, timeZone })?.state, 'soon');
  assert.equal(deadlineDisplay(deadline('2026-12-10', '12:01'), 'ongoing', { now, timeZone })?.state, 'upcoming');
});

test('a passed deadline is overdue, but the exact deadline minute is not', () => {
  assert.equal(deadlineDisplay(deadline('2026-12-07', '11:59'), 'pending', { now, timeZone })?.stateLabel, 'Overdue');
  assert.equal(deadlineDisplay(deadline('2026-12-07', '12:00'), 'pending', { now, timeZone })?.state, 'soon');
});

test('a done task shows as done whatever its deadline', () => {
  assert.equal(deadlineDisplay(deadline('2026-12-01'), 'done', { now, timeZone })?.state, 'done');
  assert.equal(deadlineDisplay(deadline('2027-06-01'), 'done', { now, timeZone })?.stateLabel, 'Done');
});

test('the date is shown in the viewer timezone, not the timezone it was entered in', () => {
  const enteredInLondon = createDeadline('2026-12-18', '20:00', 'Europe/London');
  assert.equal(deadlineDisplay(enteredInLondon, 'pending', { now, timeZone })?.text, 'Sat 19 Dec, 04:00');
});

test('the year is shown only when it is not the current year', () => {
  assert.equal(deadlineDisplay(deadline('2027-01-04', '09:00'), 'pending', { now, timeZone })?.text, 'Mon 4 Jan 2027, 09:00');
});

test('a deadline today or tomorrow in the viewer timezone says Today or Tomorrow', () => {
  assert.equal(deadlineDisplay(deadline('2026-12-07'), 'pending', { now, timeZone })?.text, 'Today, 23:59');
  assert.equal(deadlineDisplay(deadline('2026-12-07', '09:00'), 'pending', { now, timeZone })?.text, 'Today, 09:00');
  assert.equal(deadlineDisplay(deadline('2026-12-08', '09:00'), 'pending', { now, timeZone })?.text, 'Tomorrow, 09:00');
  assert.equal(deadlineDisplay(deadline('2026-12-09', '09:00'), 'pending', { now, timeZone })?.text, 'Wed 9 Dec, 09:00');
});

test('Today and Tomorrow follow the viewer calendar day, not the entry timezone', () => {
  const enteredInLondon = createDeadline('2026-12-07', '20:00', 'Europe/London');
  assert.equal(deadlineDisplay(enteredInLondon, 'pending', { now, timeZone })?.text, 'Tomorrow, 04:00');
});

test('September is written with three letters, like every other month', () => {
  assert.equal(deadlineDisplay(deadline('2027-09-28'), 'pending', { now, timeZone })?.text, 'Tue 28 Sep 2027, 23:59');
  assert.equal(deadlineDisplay(deadline('2027-09-28'), 'pending', { now, timeZone, format: 'compact' })?.text, '28 Sep, 23:59');
});

test('the calendar can show only the time', () => {
  assert.equal(deadlineDisplay(deadline('2026-12-18', '14:00'), 'done', { now, timeZone, format: 'time' })?.text, '14:00');
});

test('only the calendar writes a midnight deadline as 24:00', () => {
  const midnight = deadline('2026-06-13', '00:00');
  assert.equal(deadlineDisplay(midnight, 'done', { now, timeZone, format: 'time' })?.text, '24:00');
  assert.equal(deadlineDisplay(midnight, 'done', { now, timeZone, format: 'compact' })?.text, '13 Jun, 00:00');
});

test('compact row dates always show a two-digit day, month and time', () => {
  const options = { now, timeZone, format: 'compact' as const };
  assert.equal(deadlineDisplay(deadline('2026-12-07', '09:00'), 'pending', options)?.text, '07 Dec, 09:00');
  assert.equal(deadlineDisplay(deadline('2026-12-08'), 'pending', options)?.text, '08 Dec, 23:59');
  assert.equal(deadlineDisplay(deadline('2027-01-04'), 'done', options)?.text, '04 Jan, 23:59');
  const enteredInLondon = createDeadline('2026-12-07', '20:00', 'Europe/London');
  assert.equal(deadlineDisplay(enteredInLondon, 'pending', options)?.text, '08 Dec, 04:00');
});

test('a task with a start shows the time as a range', () => {
  const start = createDeadline('2026-11-25', '09:00', 'Asia/Singapore');
  const end = createDeadline('2026-11-25', '11:00', 'Asia/Singapore');
  const options = { now: new Date('2026-11-01T00:00:00Z'), timeZone: 'Asia/Singapore', start };
  assert.equal(deadlineDisplay(end, 'pending', { ...options, format: 'time' })?.text, '09:00–11:00');
  assert.equal(deadlineDisplay(end, 'pending', { ...options, format: 'compact' })?.text, '25 Nov, 09:00–11:00');
  assert.match(deadlineDisplay(end, 'pending', options)?.text ?? '', /Wed 25 Nov, 09:00–11:00/);
});
