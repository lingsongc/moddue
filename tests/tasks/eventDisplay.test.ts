import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventWhen } from '../../src/shared/features/events/domain/event';
import { eventDays, eventRangeText, eventShortText, eventStatus } from '../../src/shared/features/events/eventDisplay';

const timeZone = 'Asia/Singapore';
const now = new Date('2026-06-10T04:00:00Z');
const when = (startDate: string, endDate: string, startTime: string | null = null, endTime: string | null = null) =>
  createEventWhen({ startDate, endDate, startTime, endTime }, timeZone);
const at = (local: string) => new Date(`${local}+08:00`);
const days = (value: Parameters<typeof eventDays>[0], zone = timeZone) => Object.values(eventDays(value, zone)).map(String);

test('event text shows one date or a range, its times, and a year only when it is not the current one', () => {
  const cases: [Parameters<typeof when>, string][] = [
    [['2026-06-12', '2026-06-12'], '12 Jun'],
    [['2026-06-12', '2026-06-14'], '12 - 14 Jun'],
    [['2026-06-28', '2026-07-02'], '28 Jun - 2 Jul'],
    [['2027-06-12', '2027-06-12'], '12 Jun 2027'],
    [['2026-12-30', '2027-01-02'], '30 Dec 2026 - 2 Jan 2027'],
    [['2026-06-12', '2026-06-12', '14:00', '16:00'], '12 Jun, 14:00 - 16:00'],
    [['2026-06-12', '2026-06-14', '14:00', '16:00'], '12 Jun, 14:00 - 14 Jun, 16:00'],
    [['2026-06-12', '2026-06-12', '22:00', '00:00'], '12 Jun, 22:00 - 24:00'],
    [['2026-12-31', '2027-01-01', '22:00', '02:00'], '31 Dec 2026, 22:00 - 1 Jan 2027, 02:00'],
  ];
  for (const [input, text] of cases) assert.equal(eventRangeText(when(...input), { now, timeZone }), text);
});

test('short event text fits a list row or a day view, where the date is already known', () => {
  const cases: [Parameters<typeof when>, string, string][] = [
    [['2026-12-16', '2026-12-16', '10:00', '16:30'], '16 Dec, 10:00', '10:00 - 16:30'],
    [['2026-12-14', '2026-12-16', '09:00', '18:00'], '14 - 16 Dec', '14 - 16 Dec'],
    [['2026-12-28', '2027-01-10'], '28 Dec - 10 Jan', '28 Dec - 10 Jan'],
    [['2026-12-07', '2026-12-07'], '07 Dec', 'All day'],
    [['2026-09-28', '2026-09-30'], '28 - 30 Sep', '28 - 30 Sep'],
    [['2026-12-16', '2026-12-16', '20:00', '00:00'], '16 Dec, 20:00', '20:00 - 24:00'],
  ];
  for (const [input, row, day] of cases) {
    assert.deepEqual([eventShortText(when(...input), 'row', timeZone), eventShortText(when(...input), 'day', timeZone)], [row, day]);
  }
});

test('an event ending at midnight belongs to the day before', () => {
  assert.deepEqual(days(when('2026-06-12', '2026-06-12', '22:00', '00:00')), ['2026-06-12', '2026-06-12']);
  assert.deepEqual(days(when('2026-06-12', '2026-06-13', '22:00', '00:01')), ['2026-06-12', '2026-06-13']);
});

test('a timed event is ongoing from its exact start and over at its exact end', () => {
  const value = when('2026-06-12', '2026-06-12', '14:00', '16:00');
  const status = (local: string) => eventStatus(value, at(local), timeZone);
  assert.deepEqual(['2026-06-12T13:59:59', '2026-06-12T14:00:00', '2026-06-12T15:59:59', '2026-06-12T16:00:00'].map(status),
    ['upcoming', 'ongoing', 'ongoing', 'ended']);
});

test('a full-day event is ongoing for the whole of its dates in the viewer timezone', () => {
  const value = when('2026-06-12', '2026-06-12');
  const status = (local: string) => eventStatus(value, at(local), timeZone);
  assert.deepEqual(['2026-06-11T23:59:59', '2026-06-12T00:00:00', '2026-06-12T23:59:59', '2026-06-13T00:00:00'].map(status),
    ['upcoming', 'ongoing', 'ongoing', 'ended']);
});

test('in another timezone timed events move with the clock and full-day events keep their dates', () => {
  const zone = 'America/New_York';
  const timed = when('2026-06-12', '2026-06-12', '09:00', '10:00');
  assert.deepEqual(days(timed, zone), ['2026-06-11', '2026-06-11']);
  assert.equal(eventRangeText(timed, { now, timeZone: zone }), '11 Jun, 21:00 - 22:00');
  assert.deepEqual(days(when('2026-06-12', '2026-06-12'), zone), ['2026-06-12', '2026-06-12']);
  assert.equal(eventRangeText(when('2026-06-12', '2026-06-12'), { now, timeZone: zone }), '12 Jun');
});
