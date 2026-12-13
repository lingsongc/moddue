import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalendarDate } from '@internationalized/date';
import { canSwipeCalendar, navigateCalendar, stepCalendarLayout, type CalendarLayout } from '../../src/shared/features/calendar/calendarLayout';

test('one swipe moves one calendar state and stops at the ends', () => {
  assert.equal(stepCalendarLayout('expanded', 'up'), 'compact');
  assert.equal(stepCalendarLayout('compact', 'up'), 'week');
  assert.equal(stepCalendarLayout('week', 'up'), 'week');
  assert.equal(stepCalendarLayout('week', 'down'), 'compact');
  assert.equal(stepCalendarLayout('compact', 'down'), 'expanded');
  assert.equal(stepCalendarLayout('expanded', 'down'), 'expanded');
});

test('a swipe that starts on scrolling content changes the calendar only when pulled down from its top', () => {
  for (const layout of ['compact', 'week'] as const) {
    assert.equal(canSwipeCalendar(layout, 'up', { scrolled: false }), false);
    assert.equal(canSwipeCalendar(layout, 'down', { scrolled: true }), false);
    assert.equal(canSwipeCalendar(layout, 'down', { scrolled: false }), true);
  }
});

test('a swipe elsewhere on the page changes the calendar unless it is already at that end', () => {
  assert.equal(canSwipeCalendar('compact', 'up', null), true);
  assert.equal(canSwipeCalendar('compact', 'down', null), true);
  assert.equal(canSwipeCalendar('expanded', 'down', null), false);
  assert.equal(canSwipeCalendar('week', 'up', null), false);
});

function navigate(month: CalendarDate, selected: CalendarDate, layout: CalendarLayout, direction: -1 | 1) {
  const next = navigateCalendar({ month, selected }, layout, direction);
  return [next.month.toString(), next.selected.toString()];
}

test('week navigation preserves the selected weekday across month and year boundaries', () => {
  const december = new CalendarDate(2026, 12, 1), date = new CalendarDate(2026, 12, 29);
  assert.deepEqual(navigate(december, date, 'week', 1), ['2027-01-01', '2027-01-05']);
  assert.deepEqual(navigate(december, date, 'week', -1), ['2026-12-01', '2026-12-22']);
});

test('month navigation keeps the selected day where possible and clamps to the end of shorter months', () => {
  const january = new CalendarDate(2027, 1, 1), date = new CalendarDate(2027, 1, 31);
  assert.deepEqual(navigate(january, date, 'compact', 1), ['2027-02-01', '2027-02-28']);
  assert.deepEqual(navigate(january, date, 'expanded', -1), ['2026-12-01', '2026-12-31']);
});

test('month navigation starts from the month on screen, not an adjacent selected date', () => {
  const december = new CalendarDate(2026, 12, 1), date = new CalendarDate(2027, 1, 2);
  assert.deepEqual(navigate(december, date, 'expanded', 1), ['2027-01-01', '2027-01-02']);
  assert.deepEqual(navigate(december, date, 'expanded', -1), ['2026-11-01', '2026-11-02']);
});
