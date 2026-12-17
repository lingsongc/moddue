import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mergeParsedModules } from '../../src/shared/features/timetable/mergeParsedModules';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingContract';

type Slot = ParsingDraft['modules'][number]['slots'][number];
const slot = (change: Partial<Slot> = {}): Slot => ({
  weekday: 'MON', startTime: '12:00', endTime: '14:00', location: null, sessionType: 'Lecture', classNumber: '1', weekPattern: null, ...change,
});
const draftOf = (...modules: ParsingDraft['modules']): ParsingDraft => ({ draftVersion: 1, modules });

test('a module listed twice becomes one, keeping its name and every class', () => {
  const merged = mergeParsedModules(draftOf(
    { code: 'CS2102', name: 'Database Systems', slots: [slot()] },
    { code: 'cs2102 ', name: null, slots: [slot({ weekday: 'FRI', sessionType: 'Tutorial', classNumber: '16', startTime: '10:00', endTime: '12:00' })] },
  ));
  assert.equal(merged.modules.length, 1);
  assert.equal(merged.modules[0].name, 'Database Systems');
  assert.deepEqual(merged.modules[0].slots.map(item => item.sessionType), ['Lecture', 'Tutorial']);
});

test('modules without a code are merged by name', () => {
  const merged = mergeParsedModules(draftOf({ code: null, name: 'Mathematics', slots: [slot()] }, { code: null, name: 'mathematics', slots: [slot({ weekday: 'TUE' })] }));
  assert.equal(merged.modules.length, 1);
  assert.equal(merged.modules[0].slots.length, 2);
});

test('a class detected twice at overlapping times is kept once, with details filled in from both', () => {
  const merged = mergeParsedModules(draftOf({ code: 'CS2106', name: null, slots: [
    slot({ sessionType: 'Tutorial', weekday: 'FRI', startTime: '15:00', endTime: '17:00', classNumber: '20', location: null }),
    slot({ sessionType: 'tutorial', weekday: 'FRI', startTime: '15:30', endTime: '17:00', classNumber: null, location: 'AS6-0206', weekPattern: { kind: 'selected', weeks: [3, 4] } }),
  ] }));
  assert.equal(merged.modules[0].slots.length, 1);
  assert.deepEqual(merged.modules[0].slots[0], slot({
    sessionType: 'Tutorial', weekday: 'FRI', startTime: '15:00', endTime: '17:00', classNumber: '20', location: 'AS6-0206', weekPattern: { kind: 'selected', weeks: [3, 4] },
  }));
});

test('different classes of the same module are never merged', () => {
  const slots = [
    slot({ weekday: 'WED' }), slot({ weekday: 'FRI' }),
    slot({ sessionType: 'Tutorial', startTime: '12:00', endTime: '13:00' }),
    slot({ sessionType: 'Lecture', classNumber: '2', startTime: '12:00', endTime: '14:00', weekday: 'WED' }),
    slot({ weekday: 'WED', startTime: '14:00', endTime: '15:00' }),
  ];
  assert.equal(mergeParsedModules(draftOf({ code: 'CS2106', name: null, slots })).modules[0].slots.length, slots.length);
});

test('modules with neither a code nor a name stay separate', () => {
  assert.equal(mergeParsedModules(draftOf({ code: null, name: null, slots: [slot()] }, { code: null, name: null, slots: [slot({ weekday: 'TUE' })] })).modules.length, 2);
});

test('a class number returned with its label is cut down to the number', () => {
  const numbers = ['TUT [06]', '[06]', 'LEC [1]', 'Tut 3', '08', '  ', null, 'Lab [22]'];
  const merged = mergeParsedModules(draftOf({ code: 'CS2106', name: null, slots: numbers.map((classNumber, index) => slot({ weekday: 'MON', startTime: `0${index}:00`, endTime: `0${index}:30`, sessionType: `Type${index}`, classNumber })) }));
  assert.deepEqual(merged.modules[0].slots.map(item => item.classNumber), ['06', '06', '1', '3', '08', null, null, '22']);
});

test('weeks in a row become every week, and every other week becomes odd or even weeks', () => {
  const given = [
    { kind: 'selected' as const, weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }, { kind: 'selected' as const, weeks: [3, 5, 7] },
    { kind: 'selected' as const, weeks: [4, 6, 8, 10] }, { kind: 'selected' as const, weeks: [13, 11, 9, 7] }, { kind: 'odd' as const }, null,
  ];
  const merged = mergeParsedModules(draftOf({ code: 'CS2106', name: null, slots: given.map((weekPattern, index) => slot({ weekday: 'TUE', startTime: `0${index}:00`, endTime: `0${index}:30`, sessionType: `Type${index}`, weekPattern })) }));
  assert.deepEqual(merged.modules[0].slots.map(item => item.weekPattern), [{ kind: 'all' }, { kind: 'odd' }, { kind: 'even' }, { kind: 'odd' }, { kind: 'odd' }, null]);
});

test('weeks that skip around, or fewer than three, stay as a list', () => {
  const given = [[3, 4], [3, 5, 9], [1, 2, 4], [2], [3, 6, 9], [5, 5, 5]];
  const merged = mergeParsedModules(draftOf({ code: 'CS2106', name: null, slots: given.map((weeks, index) => slot({ weekday: 'TUE', startTime: `0${index}:00`, endTime: `0${index}:30`, sessionType: `Type${index}`, weekPattern: { kind: 'selected', weeks } })) }));
  assert.deepEqual(merged.modules[0].slots.map(item => item.weekPattern), [[3, 4], [3, 5, 9], [1, 2, 4], [2], [3, 6, 9], [5]].map(weeks => ({ kind: 'selected', weeks })));
});
