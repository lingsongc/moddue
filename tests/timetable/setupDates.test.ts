import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateCalendar } from '../../src/shared/features/handbooks/calendarEstimate';
import { schoolFor, specialWeekName } from '../../src/shared/features/handbooks/schools';
import { periodProblems, setupDatesFrom, sortedWeeks, weekProblems } from '../../src/shared/features/handbooks/setupDates';

const nus = () => setupDatesFrom(
  estimateCalendar({ level: 'university', school: 'nus', period: 'semester-1', startingYear: 2026 }),
  kind => specialWeekName(kind, schoolFor('university', 'nus')),
);

test('estimated dates pass both checks', () => {
  assert.deepEqual(periodProblems(nus()), {});
  assert.deepEqual(weekProblems(nus()), {});
});

test('special weeks use each school’s own names', () => {
  const ntu = setupDatesFrom(estimateCalendar({ level: 'university', school: 'ntu', period: 'semester-1', startingYear: 2026 }),
    kind => specialWeekName(kind, schoolFor('university', 'ntu')));
  assert.deepEqual(ntu.specialWeeks.map(week => week.label), ['Recess', 'Revision', 'Finals']);
  const school = setupDatesFrom(estimateCalendar({ level: 'secondary', school: 'others', period: null, startingYear: 2026 }),
    kind => specialWeekName(kind, undefined));
  assert.deepEqual(school.specialWeeks.map(week => week.label), ['March Holidays', 'June Holidays', 'September Holidays']);
  const rp = setupDatesFrom(estimateCalendar({ level: 'polytechnic', school: 'rp', period: 'semester-1', startingYear: 2026 }),
    kind => specialWeekName(kind, schoolFor('polytechnic', 'rp')));
  assert.deepEqual(rp.specialWeeks.map(week => week.label), ['Break', 'Final Assessment']);
});

test('missing or reversed periods are reported on their own field', () => {
  assert.deepEqual(periodProblems({ ...nus(), handbook: ['', '2027-01-10'] }), { handbook: 'Enter the Handbook period’s start and end dates.' });
  assert.deepEqual(periodProblems({ ...nus(), teaching: ['2026-12-05', '2026-08-10'] }), { teaching: 'The teaching period must end after it starts.' });
});

test('a teaching period outside the Handbook period is reported on the teaching period', () => {
  assert.deepEqual(periodProblems({ ...nus(), teaching: ['2026-07-27', '2026-12-05'] }),
    { teaching: 'The teaching period must fall within the Handbook period.' });
});

test('a special week outside the teaching period or overlapping another is reported on that week', () => {
  const dates = nus();
  const moved = (kind: string, start: string, end: string) => ({
    ...dates, specialWeeks: dates.specialWeeks.map(week => week.kind === kind ? { ...week, start, end } : week),
  });
  assert.deepEqual(weekProblems(moved('finals', '2026-11-21', '2026-12-12')), { finals: 'Special weeks must fall within the teaching period.' });
  assert.deepEqual(weekProblems(moved('reading', '2026-11-14', '2026-11-22')), { finals: 'This overlaps Reading.' });
});

test('special weeks moved out of order are saved in date order', () => {
  const dates = nus();
  const swapped = dates.specialWeeks.map(week => week.kind === 'reading' ? { ...week, start: '2026-09-01', end: '2026-09-07' } : week);
  assert.deepEqual(weekProblems({ ...dates, specialWeeks: swapped }), {});
  assert.deepEqual(sortedWeeks(swapped).map(week => week.kind), ['reading', 'recess', 'finals']);
});
