import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { academicWeeks } from '../../src/shared/features/timetable/academicWeeks';
import { initialWeekIndex, stepWeek } from '../../src/shared/features/timetable/weekNavigation';

const weeks = academicWeeks({ teachingPeriod: { start: '2026-08-10', end: '2026-10-04' }, specialWeeks: [] });

test('the timetable opens on the week containing today', () => {
  assert.equal(initialWeekIndex(weeks, '2026-08-19'), 1);
});

test('before the first week it opens on the first, and after the last on the last', () => {
  assert.equal(initialWeekIndex(weeks, '2026-07-01'), 0);
  assert.equal(initialWeekIndex(weeks, '2027-01-01'), weeks.length - 1);
});

test('stepping stops at the first and last weeks', () => {
  assert.equal(stepWeek(0, -1, 8), 0);
  assert.equal(stepWeek(3, 1, 8), 4);
  assert.equal(stepWeek(7, 1, 8), 7);
});
