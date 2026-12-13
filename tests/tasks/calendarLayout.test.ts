import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDate } from '@internationalized/date';
import { navigateCalendar, snapCalendarLayout } from '../../src/shared/features/calendar/calendarLayout';

test('a small pointer movement retains the calendar state while deliberate drags snap between states', () => {
  assert.equal(snapCalendarLayout('compact', 2), 'compact');
  assert.equal(snapCalendarLayout('expanded', 75), 'compact');
  assert.equal(snapCalendarLayout('compact', 75), 'week');
  assert.equal(snapCalendarLayout('week', -75), 'compact');
  assert.equal(snapCalendarLayout('compact', -75), 'expanded');
  assert.equal(snapCalendarLayout('expanded', -1000), 'expanded');
  assert.equal(snapCalendarLayout('expanded', 1000), 'week');
});

test('week navigation preserves the selected weekday across month and year boundaries', () => {
  const date = new CalendarDate(2026, 12, 29);
  assert.equal(navigateCalendar(date, 'week', 1).toString(), '2027-01-05');
  assert.equal(navigateCalendar(date, 'week', -1).toString(), '2026-12-22');
});

test('month navigation keeps the selected day where possible and clamps to the end of shorter months', () => {
  const date = new CalendarDate(2027, 1, 31);
  assert.equal(navigateCalendar(date, 'compact', 1).toString(), '2027-02-28');
  assert.equal(navigateCalendar(date, 'expanded', -1).toString(), '2026-12-31');
});
