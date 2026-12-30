import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { timetableClock, timetableDate, timetableLayout } from '../../src/shared/features/timetable/timetableLayout';
import type { ModuleDraft, ClassDraft } from '../../src/shared/features/timetable/timetableDraft';

const module: ModuleDraft = { id: 'module', code: 'CS2040S', title: '', colour: 'sky' };
const classDraft = (id: string, day: string, start: number | null, end: number | null): ClassDraft =>
  ({ id, moduleId: 'module', day, start, end, location: '', type: '', group: '' });
const placement = (day: { blocks: { classDraft: ClassDraft; lane: number; lanes: number }[] }) =>
  day.blocks.map(block => [block.classDraft.id, block.lane, block.lanes]);

test("today and the current time follow the timetable's timezone, not the device's", () => {
  const instant = new Date('2026-12-07T23:30:00Z');
  assert.deepEqual(timetableClock('Asia/Singapore', instant), { day: 'tuesday', minutes: 7 * 60 + 30 });
  assert.deepEqual(timetableClock('Europe/London', instant), { day: 'monday', minutes: 23 * 60 + 30 });
});

test('an empty timetable shows Monday to Friday from 09:00 to 17:00', () => {
  const layout = timetableLayout([], []);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
  assert.equal(layout.startHour, 9);
  assert.equal(layout.endHour, 17);
});

test('weekend days appear only when they have classes', () => {
  const layout = timetableLayout([module], [classDraft('a', 'sunday', 600, 660)]);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'sunday']);
});

test('the hours cover whole hours around early and late classes', () => {
  const layout = timetableLayout([module], [classDraft('a', 'monday', 8 * 60 + 30, 9 * 60 + 30), classDraft('b', 'friday', 17 * 60, 18 * 60 + 15)]);
  assert.equal(layout.startHour, 8);
  assert.equal(layout.endHour, 19);
});

test('classes without valid times, a known module or a weekday are left out', () => {
  const layout = timetableLayout([module], [
    classDraft('untimed', 'monday', null, 660), classDraft('backwards', 'monday', 700, 600),
    { ...classDraft('orphan', 'monday', 600, 660), moduleId: 'missing' }, classDraft('noday', '', 600, 660),
  ]);
  assert.equal(layout.days.flatMap(day => day.blocks).length, 0);
});

test('classes are ordered by start time and clashing classes share lanes side by side', () => {
  const layout = timetableLayout([module], [
    classDraft('c', 'monday', 660, 720), classDraft('a', 'monday', 600, 690), classDraft('b', 'monday', 630, 660),
    classDraft('d', 'monday', 780, 840),
  ]);
  assert.deepEqual(placement(layout.days[0]), [['a', 0, 2], ['b', 1, 2], ['c', 1, 2], ['d', 0, 1]]);
});

test('a class that starts when another ends does not clash with it', () => {
  const layout = timetableLayout([module], [classDraft('a', 'tuesday', 600, 660), classDraft('b', 'tuesday', 660, 720)]);
  assert.deepEqual(placement(layout.days[1]), [['a', 0, 1], ['b', 0, 1]]);
});

test('without a minimum the hours are exactly the whole hours around every class', () => {
  const layout = timetableLayout([module], [classDraft('a', 'monday', 10 * 60, 12 * 60)]);
  assert.deepEqual([layout.startHour, layout.endHour], [10, 12]);
});

test('hours can come from other classes than the shown ones, while weekend days follow the shown ones', () => {
  const early = classDraft('early', 'saturday', 8 * 60, 9 * 60);
  const shown = classDraft('shown', 'monday', 11 * 60, 12 * 60);
  const layout = timetableLayout([module], [early, shown], { shown: [shown] });
  assert.deepEqual([layout.startHour, layout.endHour], [8, 12]);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
  assert.deepEqual(layout.days.flatMap(day => day.blocks.map(block => block.classDraft.id)), ['shown']);
  assert.ok(timetableLayout([module], [early, shown]).days.some(day => day.day === 'saturday'), 'the full list shows the Saturday class');
  const own = timetableLayout([module], [early, shown], { shown: [shown], hoursFrom: [shown] });
  assert.deepEqual([own.startHour, own.endHour], [11, 12]);
});

test('with a minimum, a late exam leaves its empty hours in the morning', () => {
  const evening = classDraft('exam', 'monday', 19 * 60, 21 * 60);
  const layout = timetableLayout([module], [evening], { minimumHours: 8 });
  assert.deepEqual([layout.startHour, layout.endHour], [13, 21]);
});

test('with a minimum, a morning exam keeps the usual 09:00 start and an exam near midnight stops at midnight', () => {
  const morning = timetableLayout([module], [classDraft('a', 'monday', 9 * 60, 11 * 60)], { minimumHours: 8 });
  assert.deepEqual([morning.startHour, morning.endHour], [9, 17]);
  const night = timetableLayout([module], [classDraft('a', 'monday', 22 * 60, 23 * 60 + 30)], { minimumHours: 8 });
  assert.deepEqual([night.startHour, night.endHour], [16, 24]);
});

test('with a minimum, classes spanning more than it keep every class', () => {
  const long = timetableLayout([module], [classDraft('a', 'monday', 8 * 60, 9 * 60), classDraft('b', 'monday', 19 * 60, 20 * 60)], { minimumHours: 8 });
  assert.deepEqual([long.startHour, long.endHour], [8, 20]);
});

test('the timetable date is the calendar date in its timezone', () => {
  const instant = new Date('2026-12-07T23:30:00Z');
  assert.equal(timetableDate('Asia/Singapore', instant), '2026-12-08');
  assert.equal(timetableDate('Europe/London', instant), '2026-12-07');
});
