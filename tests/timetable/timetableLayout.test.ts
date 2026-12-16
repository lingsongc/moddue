import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { timetableClock, timetableDate, timetableLayout } from '../../src/shared/features/timetable/timetableLayout';
import type { ModuleDraft, SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

const module: ModuleDraft = { id: 'module', code: 'CS2040S', title: '', colour: 'sky' };
const session = (id: string, day: string, start: number | null, end: number | null): SessionDraft =>
  ({ id, moduleId: 'module', day, start, end, location: '', type: '', group: '' });
const placement = (day: { blocks: { session: SessionDraft; lane: number; lanes: number }[] }) =>
  day.blocks.map(block => [block.session.id, block.lane, block.lanes]);

test("today and the current time follow the timetable's timezone, not the device's", () => {
  const instant = new Date('2026-12-07T23:30:00Z');
  assert.deepEqual(timetableClock('Asia/Singapore', instant), { day: 'tuesday', minutes: 7 * 60 + 30 });
  assert.deepEqual(timetableClock('Europe/London', instant), { day: 'monday', minutes: 23 * 60 + 30 });
});

test('an empty timetable shows Monday to Friday from 10:00 to 16:00', () => {
  const layout = timetableLayout([], []);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
  assert.equal(layout.startHour, 10);
  assert.equal(layout.endHour, 16);
});

test('weekend days appear only when they have classes', () => {
  const layout = timetableLayout([module], [session('a', 'sunday', 600, 660)]);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'sunday']);
});

test('the hours widen to whole hours around early and late classes', () => {
  const layout = timetableLayout([module], [session('a', 'monday', 8 * 60 + 30, 9 * 60 + 30), session('b', 'friday', 17 * 60, 18 * 60 + 15)]);
  assert.equal(layout.startHour, 8);
  assert.equal(layout.endHour, 19);
});

test('classes without valid times, a known module or a weekday are left out', () => {
  const layout = timetableLayout([module], [
    session('untimed', 'monday', null, 660), session('backwards', 'monday', 700, 600),
    { ...session('orphan', 'monday', 600, 660), moduleId: 'missing' }, session('noday', '', 600, 660),
  ]);
  assert.equal(layout.days.flatMap(day => day.blocks).length, 0);
});

test('classes are ordered by start time and clashing classes share lanes side by side', () => {
  const layout = timetableLayout([module], [
    session('c', 'monday', 660, 720), session('a', 'monday', 600, 690), session('b', 'monday', 630, 660),
    session('d', 'monday', 780, 840),
  ]);
  assert.deepEqual(placement(layout.days[0]), [['a', 0, 2], ['b', 1, 2], ['c', 1, 2], ['d', 0, 1]]);
});

test('a class that starts when another ends does not clash with it', () => {
  const layout = timetableLayout([module], [session('a', 'tuesday', 600, 660), session('b', 'tuesday', 660, 720)]);
  assert.deepEqual(placement(layout.days[1]), [['a', 0, 1], ['b', 0, 1]]);
});

test('hours and weekend days come from every class while only the shown classes are placed', () => {
  const early = session('early', 'saturday', 8 * 60, 9 * 60);
  const shown = session('shown', 'monday', 11 * 60, 12 * 60);
  const layout = timetableLayout([module], [early, shown], [shown]);
  assert.equal(layout.startHour, 8);
  assert.deepEqual(layout.days.map(day => day.day), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
  assert.deepEqual(layout.days.flatMap(day => day.blocks.map(block => block.session.id)), ['shown']);
});

test('the timetable date is the calendar date in its timezone', () => {
  const instant = new Date('2026-12-07T23:30:00Z');
  assert.equal(timetableDate('Asia/Singapore', instant), '2026-12-08');
  assert.equal(timetableDate('Europe/London', instant), '2026-12-07');
});
