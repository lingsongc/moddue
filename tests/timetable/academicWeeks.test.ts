import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { academicWeeks, initialWeekIndex, runsInWeek, stepWeek, teachingWeekCount, weekCode, weekIndexOn, weekLabel } from '../../src/shared/features/timetable/academicWeeks';

// A NUS-style semester: 6 teaching weeks, recess, 6 more, reading week, then exams starting on a Saturday.
const handbook = {
  teachingPeriod: { start: '2026-08-10', end: '2026-12-05' },
  specialWeeks: [
    { kind: 'recess' as const, start: '2026-09-21', end: '2026-09-27' },
    { kind: 'reading' as const, start: '2026-11-16', end: '2026-11-20' },
    { kind: 'finals' as const, start: '2026-11-21', end: '2026-12-05' },
  ],
};

test('teaching weeks are numbered and recess, reading and exam weeks are not', () => {
  const weeks = academicWeeks(handbook);
  assert.deepEqual(weeks.slice(0, 7).map(weekLabel),
    ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6', 'Recess']);
  assert.equal(weekLabel(weeks[7]), 'Week 7');
  assert.deepEqual(weeks.slice(-4).map(weekLabel), ['Week 13', 'Reading', 'Exam', 'Exam']);
});

test('a week with Reading on weekdays and exams from Saturday counts as Reading week', () => {
  const weeks = academicWeeks(handbook);
  assert.equal(weekLabel(weeks[weekIndexOn(weeks, '2026-11-21')]), 'Reading');
  assert.equal(weekLabel(weeks[weekIndexOn(weeks, '2026-11-23')]), 'Exam');
});

test('a date is found in its Monday-to-Sunday week, and outside the weeks it is not found', () => {
  const weeks = academicWeeks(handbook);
  assert.equal(weekIndexOn(weeks, '2026-08-10'), 0);
  assert.equal(weekIndexOn(weeks, '2026-08-16'), 0);
  assert.equal(weekIndexOn(weeks, '2026-08-17'), 1);
  assert.equal(weekIndexOn(weeks, '2026-08-01'), -1);
  assert.equal(weekIndexOn(weeks, '2027-01-01'), -1);
});

test('a Handbook without a teaching period has no weeks', () => {
  assert.deepEqual(academicWeeks({ teachingPeriod: null, specialWeeks: [] }), []);
});

test('classes run by their pattern on teaching week numbers, and never in other weeks', () => {
  const weeks = academicWeeks(handbook);
  const week = (label: string) => weeks.find(item => weekLabel(item) === label)!;
  assert.equal(runsInWeek({ kind: 'all' }, week('Week 3')), true);
  assert.equal(runsInWeek({ kind: 'odd' }, week('Week 3')), true);
  assert.equal(runsInWeek({ kind: 'odd' }, week('Week 4')), false);
  assert.equal(runsInWeek({ kind: 'even' }, week('Week 4')), true);
  assert.equal(runsInWeek({ kind: 'selected', weeks: [3, 5, 7] }, week('Week 5')), true);
  assert.equal(runsInWeek({ kind: 'selected', weeks: [3, 5, 7] }, week('Week 6')), false);
});

test('a class without a stored pattern runs every teaching week', () => {
  const weeks = academicWeeks(handbook);
  assert.equal(runsInWeek(null, weeks[0]), true);
  assert.equal(runsInWeek(undefined, weeks[0]), true);
  assert.equal(runsInWeek(null, weeks[6]), false);
});

test('recess does not use up a week number, so week 7 follows the recess', () => {
  const weeks = academicWeeks(handbook);
  assert.equal(runsInWeek({ kind: 'selected', weeks: [7] }, weeks[7]), true);
  assert.equal(runsInWeek({ kind: 'selected', weeks: [7] }, weeks[6]), false);
});

test('school holidays are named by their month and take no week number', () => {
  const weeks = academicWeeks({
    teachingPeriod: { start: '2026-01-05', end: '2026-03-27' },
    specialWeeks: [{ kind: 'march-holidays', start: '2026-03-14', end: '2026-03-22' }],
  });
  assert.ok(weeks.some(week => weekLabel(week) === 'March holidays'));
});

test('a Handbook offers as many week numbers as it has teaching weeks, and 13 when it has none', () => {
  assert.equal(teachingWeekCount(handbook), 13);
  assert.equal(teachingWeekCount({ teachingPeriod: { start: '2026-08-10', end: '2026-09-06' }, specialWeeks: [] }), 4);
  assert.equal(teachingWeekCount({ teachingPeriod: null, specialWeeks: [] }), 13);
});

test('each kind of week has a short code for the Today button', () => {
  const weeks = academicWeeks({ teachingPeriod: { start: '2026-08-10', end: '2026-12-05' }, specialWeeks: [
    { kind: 'recess', start: '2026-09-21', end: '2026-09-27' }, { kind: 'reading', start: '2026-11-21', end: '2026-11-27' }, { kind: 'finals', start: '2026-11-28', end: '2026-12-05' }] });
  assert.deepEqual([weeks[0], weeks.find(w => w.kind === 'recess')!, weeks.find(w => w.kind === 'reading')!, weeks.find(w => w.kind === 'exam')!].map(weekCode), ['W1', 'RC', 'RW', 'EX']);
});

test('weeks outside the teaching period but inside the Handbook period are vacation weeks', () => {
  const weeks = academicWeeks({ ...handbook, startDate: '2026-08-03', endDate: '2027-01-10' });
  assert.deepEqual(weeks.slice(0, 2).map(weekLabel), ['Vacation', 'Week 1']);
  assert.deepEqual(weeks.slice(-7).map(weekLabel), ['Exam', 'Exam', 'Vacation', 'Vacation', 'Vacation', 'Vacation', 'Vacation']);
  assert.equal(weekCode(weeks[weeks.length - 1]), 'V');
  assert.equal(weeks[weeks.length - 1].end, '2027-01-10');
  assert.equal(runsInWeek({ kind: 'all' }, weeks[weeks.length - 1]), false);
  assert.equal(teachingWeekCount({ ...handbook, startDate: '2026-08-03', endDate: '2027-01-10' }), 13);
});

test('an exam week keeps its kind when its Sunday falls after the teaching period', () => {
  const weeks = academicWeeks({ ...handbook, endDate: '2027-01-10' });
  assert.equal(weekLabel(weeks.find(week => week.start === '2026-11-30')!), 'Exam');
});

const navigationWeeks = academicWeeks({ teachingPeriod: { start: '2026-08-10', end: '2026-10-04' }, specialWeeks: [] });

test('the timetable opens on the week containing today', () => {
  assert.equal(initialWeekIndex(navigationWeeks, '2026-08-19'), 1);
});

test('before the first week it opens on the first, and after the last on the last', () => {
  assert.equal(initialWeekIndex(navigationWeeks, '2026-07-01'), 0);
  assert.equal(initialWeekIndex(navigationWeeks, '2027-01-01'), navigationWeeks.length - 1);
});

test('stepping stops at the first and last weeks', () => {
  assert.equal(stepWeek(0, -1, 8), 0);
  assert.equal(stepWeek(3, 1, 8), 4);
  assert.equal(stepWeek(7, 1, 8), 7);
});
