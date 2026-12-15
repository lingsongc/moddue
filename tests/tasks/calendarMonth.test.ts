import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDate } from '@internationalized/date';
import { calendarMonthDays, dayEntries } from '../../src/shared/features/calendar/calendarMonth';
import { createEventWhen } from '../../src/shared/features/events/domain/event';
import type { ListedTask } from '../../src/shared/features/tasks/data-access/taskRepository';
import { createDeadline } from '../../src/shared/features/tasks/domain/task';

function task(id: string, date: string | null, time = '23:59', zone = 'Asia/Singapore'): ListedTask {
  return { createdAt: 1, record: { schemaVersion: 1, appDataId: 'data', id, title: id, moduleId: null, category: 'admin', status: 'pending',
    deadline: date ? createDeadline(date, time, zone) : null } };
}

const none = { tasks: [], events: [] };

test('a month includes leading and trailing dates in complete Monday-first weeks', () => {
  const weeks = calendarMonthDays(new CalendarDate(2026, 12, 12), none, 'UTC');
  assert.equal(weeks.length, 5);
  assert.ok(weeks.every(week => week.length === 7));
  assert.equal(weeks[0][0].date.toString(), '2026-11-30');
  assert.equal(weeks.at(-1)?.at(-1)?.date.toString(), '2027-01-03');
  assert.equal(weeks.flat().filter(day => !day.outsideMonth).length, 31);
  assert.equal(weeks[0][0].outsideMonth, true);
  assert.equal(weeks[0][1].outsideMonth, false);
});

test('four- and six-week months and leap days keep only the weeks needed to display the month', () => {
  const february = calendarMonthDays(new CalendarDate(2021, 2, 1), none, 'UTC');
  assert.equal(february.length, 4);
  assert.equal(february.flat().at(-1)?.date.toString(), '2021-02-28');
  const sixWeeks = calendarMonthDays(new CalendarDate(2026, 3, 1), none, 'UTC');
  assert.equal(sixWeeks.length, 6);
  assert.equal(sixWeeks[0][0].date.toString(), '2026-02-23');
  assert.equal(sixWeeks.at(-1)?.at(-1)?.date.toString(), '2026-04-05');
  const leap = calendarMonthDays(new CalendarDate(2028, 2, 1), none, 'UTC');
  assert.equal(leap.flat().filter(day => !day.outsideMonth).length, 29);
});

test('deadlines follow the viewer timezone, including adjacent-month tasks, without changing the saved deadline', () => {
  const tasks = [task('midnight', '2026-12-01', '00:30')];
  const before = JSON.stringify(tasks);
  const utc = calendarMonthDays(new CalendarDate(2026, 12, 1), { tasks, events: [] }, 'UTC').flat();
  const singapore = calendarMonthDays(new CalendarDate(2026, 12, 1), { tasks, events: [] }, 'Asia/Singapore').flat();
  assert.equal(utc.find(day => day.tasks.length)?.date.toString(), '2026-11-30');
  assert.equal(singapore.find(day => day.tasks.length)?.date.toString(), '2026-12-01');
  assert.equal(JSON.stringify(tasks), before);
});

test('the calendar includes completed and General tasks, omits undated tasks and orders each day by instant then title', () => {
  const tasks = [task('Zulu', '2026-12-12'), task('Undated', null), task('Alpha', '2026-12-12'), task('Early', '2026-12-12', '09:00')];
  tasks[0].record.status = 'done';
  const days = calendarMonthDays(new CalendarDate(2026, 12, 1), { tasks, events: [] }, 'Asia/Singapore').flat();
  const shown = days.flatMap(day => day.tasks);
  assert.deepEqual(shown.map(item => item.record.id), ['Early', 'Alpha', 'Zulu']);
  assert.equal(shown[2].record.status, 'done');
  assert.ok(days.find(day => day.date.toString() === '2026-12-12')?.tasks.every(item => item.record.moduleId === null));
});

test('clock changes group deadlines by local calendar date rather than a fixed timezone offset', () => {
  const tasks = [task('before', '2026-03-08', '04:30', 'UTC'), task('after', '2026-03-09', '04:30', 'UTC')];
  const days = calendarMonthDays(new CalendarDate(2026, 3, 1), { tasks, events: [] }, 'America/New_York').flat();
  assert.equal(days.find(day => day.tasks.some(item => item.record.id === 'before'))?.date.toString(), '2026-03-07');
  assert.equal(days.find(day => day.tasks.some(item => item.record.id === 'after'))?.date.toString(), '2026-03-09');
});

test('a task due at midnight is on the day before, and one due a minute later is not', () => {
  const days = calendarMonthDays(new CalendarDate(2026, 6, 1), { tasks: [task('midnight', '2026-06-13', '00:00'), task('later', '2026-06-13', '00:01')], events: [] }, 'Asia/Singapore').flat();
  const dayOf = (id: string) => days.find(day => day.tasks.some(item => item.record.id === id))?.date.toString();
  assert.equal(dayOf('midnight'), '2026-06-12');
  assert.equal(dayOf('later'), '2026-06-13');
});

test('a week can start on Sunday, which changes the weeks a month needs and where an event is split', () => {
  const february = new CalendarDate(2026, 2, 1);
  assert.equal(calendarMonthDays(february, none, 'UTC', { weekStart: 'sun' }).length, 4);
  assert.equal(calendarMonthDays(february, none, 'UTC', { weekStart: 'mon' }).length, 5);
  const camp = { createdAt: 1, record: { schemaVersion: 1 as const, appDataId: 'data', id: 'camp', title: 'Camp', moduleId: null,
    when: createEventWhen({ startDate: '2026-02-14', endDate: '2026-02-16', startTime: null, endTime: null }, 'UTC') } };
  const bars = (weekStart: 'mon' | 'sun') => calendarMonthDays(february, { tasks: [], events: [camp] }, 'UTC', { weekStart }).flat()
    .flatMap(day => day.bars.map(bar => [day.date.toString(), bar.span]));
  assert.deepEqual(bars('mon'), [['2026-02-14', 2], ['2026-02-16', 1]]);
  assert.deepEqual(bars('sun'), [['2026-02-14', 1], ['2026-02-15', 2]]);
});

test('hidden tasks and events are counted together, on every day a hidden event covers', () => {
  const event = (id: string, endDate: string) => ({ createdAt: 1, record: { schemaVersion: 1 as const, appDataId: 'data', id, title: id, moduleId: null,
    when: createEventWhen({ startDate: '2026-12-08', endDate, startTime: null, endTime: null }, 'UTC') } });
  const days = calendarMonthDays(new CalendarDate(2026, 12, 1), { events: [event('a', '2026-12-10'), event('b', '2026-12-10'), event('c', '2026-12-09')],
    tasks: [task('one', '2026-12-08'), task('two', '2026-12-08')] }, 'Asia/Singapore', { capacity: 3 }).flat();
  const on = (date: string) => days.find(day => day.date.toString() === date)!;
  assert.deepEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map(date => on(date).hiddenEntries), [3, 1, 0, 0]);
  assert.equal(on('2026-12-08').shownTasks.length, 0);
  assert.equal(on('2026-12-08').tasks.length, 2);
  assert.equal(on('2026-12-08').events.length, 3);
});

test('one day’s entries match what its month holds for it, in the same order', () => {
  const data = { tasks: [task('Zulu', '2026-12-12'), task('Early', '2026-12-12', '09:00'), task('Other', '2026-12-13')],
    events: [{ createdAt: 1, record: { schemaVersion: 1 as const, appDataId: 'data', id: 'camp', title: 'camp', moduleId: null,
      when: createEventWhen({ startDate: '2026-12-11', endDate: '2026-12-12', startTime: null, endTime: null }, 'UTC') } }] };
  const { tasks, events } = dayEntries(new CalendarDate(2026, 12, 12), data, 'Asia/Singapore');
  assert.deepEqual([tasks.map(item => item.record.id), events.map(item => item.record.id)], [['Early', 'Zulu'], ['camp']]);
  assert.deepEqual(dayEntries(new CalendarDate(2026, 12, 14), data, 'Asia/Singapore'), { tasks: [], events: [] });
});
