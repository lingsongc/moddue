import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ModuleSave, SavedTimetable } from '../../src/shared/features/academic/data-access/academicRepository';
import { describeImport, saveParsedTimetable } from '../../src/shared/features/timetable/saveParsedTimetable';
import type { ParsingDraft } from '../../src/shared/features/timetable/parsingContract';

type Slot = ParsingDraft['modules'][number]['slots'][number];
const slot = (change: Partial<Slot> = {}): Slot => ({
  weekday: 'MON', startTime: '10:00', endTime: '12:00', location: null, sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' }, ...change,
});
const draftOf = (...modules: ParsingDraft['modules']): ParsingDraft => ({ draftVersion: 1, modules });
const timetable = (educationLevel = 'university', institution: string | null = 'nus'): SavedTimetable => ({
  handbook: { appDataId: 'app', id: 'handbook', educationLevel, institution }, timetable: { id: 'timetable' }, modules: [], slots: [],
} as unknown as SavedTimetable);
const recorder = () => {
  const saved: ModuleSave[] = [];
  return { saved, save: async (input: ModuleSave) => { saved.push(input); } };
};
const recordOf = (input: ModuleSave) => ('record' in input.module ? input.module.record : input.module) as unknown as { code?: string; name?: string };

test('modules are described by code and name with their classes counted by type', () => {
  const rows = describeImport(timetable(), draftOf({ code: 'CS2030S', name: 'Programming Methodology II', slots: [
    slot(), slot({ weekday: 'TUE' }), slot({ sessionType: 'tutorial', weekday: 'WED' }), slot({ sessionType: 'Lab', weekday: 'THU' }), slot({ sessionType: null, weekday: 'FRI' }),
  ] }, { code: 'MA1521', name: 'Calculus', slots: [] }));
  assert.deepEqual(rows.map(({ title, counts }) => ({ title, counts })), [
    { title: 'CS2030S · Programming Methodology II', counts: '2 Lectures, 1 Tutorial, 1 Lab, 1 Class' },
    { title: 'MA1521 · Calculus', counts: 'No classes' },
  ]);
  assert.deepEqual(rows.map(row => row.note), ['New', 'New']);
});

test('classes are counted by the school\'s own type names', () => {
  const rows = describeImport(timetable('university', 'ntu'), draftOf({ code: 'SC2002', name: null, slots: [
    slot({ sessionType: 'LEC/STU' }), slot({ sessionType: 'SEM', weekday: 'TUE' }), slot({ sessionType: 'SEM', weekday: 'WED' }),
  ] }));
  assert.equal(rows[0].counts, '1 Lecture, 2 Seminars');
});

test('every module that can be saved is saved with its classes, and nothing is left', async () => {
  const { saved, save } = recorder();
  const outcome = await saveParsedTimetable(timetable(), draftOf(
    { code: 'CS2030S', name: null, slots: [slot(), slot({ weekday: 'WED' })] }, { code: 'MA1521', name: null, slots: [slot({ weekday: 'TUE' })] },
  ), save);
  assert.equal(outcome.left, null);
  assert.deepEqual(saved.map(input => [recordOf(input).code, input.slots.length]), [['CS2030S', 2], ['MA1521', 1]]);
});

test('a module that cannot be saved as read is returned for review while the rest are saved', async () => {
  const { saved, save } = recorder();
  const noCode = { code: null, name: 'Mathematics', slots: [slot()] };
  const outcome = await saveParsedTimetable(timetable(), draftOf({ code: 'CS2030S', name: null, slots: [slot()] }, noCode), save);
  assert.deepEqual(saved.map(input => recordOf(input).code), ['CS2030S']);
  assert.deepEqual(outcome.left, draftOf(noCode));
});

test('school levels save a subject by its title', async () => {
  const { saved, save } = recorder();
  const outcome = await saveParsedTimetable(timetable('secondary'), draftOf({ code: null, name: 'Mathematics', slots: [slot({ sessionType: 'Class' })] }), save);
  assert.equal(outcome.left, null);
  assert.equal(recordOf(saved[0]).name, 'Mathematics');
});

test('a module that is already saved gets only its new classes, leaving its saved classes as they are', async () => {
  const { saved, save } = recorder();
  const savedSlot = {
    schemaVersion: 1, id: 'slot-1', appDataId: 'app', timetableId: 'timetable', moduleId: 'module-1', weekday: 'MON', startTime: '10:00', endTime: '12:00',
    timezone: 'Europe/London', location: null, sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' },
  };
  const existing = {
    ...timetable(),
    modules: [{ record: { schemaVersion: 1, id: 'module-1', appDataId: 'app', handbookId: 'handbook', code: 'CS2030S', name: null, colour: null } }],
    slots: [{ record: { ...savedSlot, id: 'slot-0', moduleId: 'other', timezone: 'Asia/Singapore' } }, { record: savedSlot }],
  } as unknown as SavedTimetable;
  await saveParsedTimetable(existing, draftOf({ code: 'CS2030S', name: null, slots: [slot(), slot({ weekday: 'TUE' })] }), save);
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].slots.map(item => ('record' in item ? item.record : item).weekday), ['TUE']);
});

test('a save that fails stops there and reports the failure', async () => {
  const failing = async () => { throw new Error('storage full'); };
  await assert.rejects(saveParsedTimetable(timetable(), draftOf({ code: 'CS2030S', name: null, slots: [slot()] }), failing), /storage full/);
});

test('a university module with no code is flagged before saving', () => {
  const rows = describeImport(timetable(), draftOf({ code: null, name: 'Mathematics', slots: [slot()] }));
  assert.equal(rows[0].note, 'Needs a code');
  assert.equal(describeImport(timetable('secondary'), draftOf({ code: null, name: 'Mathematics', slots: [slot()] }))[0].note, 'New');
});
