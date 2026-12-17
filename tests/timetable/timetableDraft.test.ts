import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  moduleError, sessionError, hasOverlaps, assignModuleColour, moduleColours, moduleSetupError, completeModuleDraft, weeksLabel, usesModuleCodes, classTypeOptions, moduleDeletionMessage, splitOvernight, joinOvernight, classEditResult, classToEdit,
  type ModuleDraft, type SessionDraft,
} from '../../src/shared/features/timetable/timetableDraft';
import { classTypesFor } from '../../src/shared/features/timetable/classTypes';

const module: ModuleDraft = { id: 'module', code: 'CS1101S', title: '', colour: 'sky' };
const session: SessionDraft = { id: 'session', moduleId: 'module', day: 'monday', start: 600, end: 660, location: '', type: '', group: '' };

test('module code is required only in contexts that use codes', () => {
  assert.ok(moduleError({ ...module, code: '' }, [], true));
  assert.equal(moduleError(module, [], true), null);
  assert.ok(moduleError({ ...module, code: '' }, [], false));
  assert.equal(moduleError({ ...module, code: '', title: 'Mathematics' }, [], false), null);
});

test('module identifiers are unique ignoring case and surrounding whitespace, while edits keep their identity', () => {
  assert.ok(moduleError({ ...module, id: 'other', code: ' cs1101s ' }, [module], true));
  assert.equal(moduleError(module, [module], true), null);
  const schoolModule = { ...module, code: '', title: 'Mathematics' };
  assert.ok(moduleError({ ...schoolModule, id: 'other', title: ' mathematics ' }, [schoolModule], false));
});

test('sessions need a known module, weekday and a time range that is not empty', () => {
  assert.equal(sessionError(session, [], [module]), null);
  for (const change of [{ moduleId: '' }, { day: '' }, { start: null }, { end: null }, { start: -1 }, { start: 1440 }, { end: 1441 }, { end: 600 }]) {
    assert.ok(sessionError({ ...session, ...change }, [], [module]));
  }
});

test('weekend sessions are allowed and duplicates are rejected without rejecting edits', () => {
  assert.equal(sessionError({ ...session, day: 'sunday' }, [], [module]), null);
  assert.ok(sessionError({ ...session, id: 'other' }, [session], [module]));
  assert.equal(sessionError(session, [session], [module]), null);
});

test('overlaps warn across modules but adjacent times and different weekdays do not overlap', () => {
  const overlapping = { ...session, id: 'other', moduleId: 'other', start: 630, end: 700 };
  assert.equal(sessionError(overlapping, [session], [module, { ...module, id: 'other' }]), null);
  assert.equal(hasOverlaps([session, overlapping]), true);
  assert.equal(hasOverlaps([session, { ...overlapping, start: 660 }]), false);
  assert.equal(hasOverlaps([session, { ...overlapping, day: 'saturday' }]), false);
});

test('the same class in odd and even weeks is not a duplicate, and they never overlap each other', () => {
  const odd = { ...session, weeks: { kind: 'odd' as const } };
  const even = { ...session, id: 'other', weeks: { kind: 'even' as const } };
  assert.equal(sessionError(even, [odd, even], [module]), null);
  assert.ok(sessionError({ ...odd, id: 'copy' }, [odd, { ...odd, id: 'copy' }], [module]));
  assert.equal(hasOverlaps([odd, even]), false);
  assert.equal(hasOverlaps([odd, { ...even, weeks: { kind: 'all' } }]), true);
  assert.equal(hasOverlaps([odd, { ...odd, id: 'other' }]), true);
});

test('a class’s weeks read as Odd Weeks, Even Weeks or its week numbers, and nothing for every week', () => {
  assert.equal(weeksLabel(undefined), null);
  assert.equal(weeksLabel({ kind: 'all' }), null);
  assert.equal(weeksLabel({ kind: 'odd' }), 'Odd Weeks');
  assert.equal(weeksLabel({ kind: 'even' }), 'Even Weeks');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [5, 2] }), 'Weeks 2, 5');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [3] }), 'Week 3');
});

test('classes without a usable time range never count as overlapping', () => {
  assert.equal(hasOverlaps([session, { ...session, id: 'other', start: null }]), false);
  assert.equal(hasOverlaps([session, { ...session, id: 'other', end: 600 }]), false);
});

test('automatic module colours normalise identifiers and repeat deterministically', () => {
  assert.equal(assignModuleColour(' CS1101S ', []), assignModuleColour('cs1101s', []));
  assert.equal(assignModuleColour('Mathematics', []), assignModuleColour('MATHEMATICS', []));
});

test('automatic module colours use unused colours before repeating and preserve earlier assignments', () => {
  const modules: ModuleDraft[] = [];
  for (let index = 0; index < moduleColours.length; index++) {
    const previous = structuredClone(modules);
    const colour = assignModuleColour(`CS${index}`, modules);
    assert.ok(!modules.some(item => item.colour === colour));
    assert.deepEqual(modules, previous);
    modules.push({ ...module, id: String(index), code: `CS${index}`, colour });
  }
  assert.ok(modules.some(item => item.colour === assignModuleColour('CS9999', modules)));
});

test('a combined module draft validates its details and nested classes together', () => {
  assert.equal(moduleSetupError(module, [module], [session], true), null);
  assert.ok(moduleSetupError({ ...module, code: '' }, [module], [session], true));
  assert.ok(moduleSetupError(module, [module], [{ ...session, end: session.start }], true));
  assert.ok(moduleSetupError(module, [module], [session, { ...session, id: 'duplicate' }], true));
});

test('a combined module may have no classes and does not validate another module’s unfinished classes', () => {
  assert.equal(moduleSetupError(module, [module], [], true), null);
  assert.equal(moduleSetupError(module, [module], [{ ...session, moduleId: 'other', end: null }], true), null);
});

test('automatic module colours never use the app primary colour', () => {
  for (const code of ['CS1101S', 'MA1521', 'GEA1000', 'Mathematics']) {
    assert.notEqual(assignModuleColour(code, []), 'primary');
  }
});

test('completing a module trims its text and assigns a colour only the first time', () => {
  const draft: ModuleDraft = { id: 'draft', code: ' cs2030 ', title: ' Programming ', colour: null };
  const first = completeModuleDraft('draft', [draft], [], true);
  assert.equal(first.error, null);
  assert.equal(first.module?.code, 'cs2030');
  assert.equal(first.module?.title, 'Programming');
  assert.ok(moduleColours.some(colour => colour.id === first.module?.colour));
  const recoloured = { ...first.module!, colour: 'rose' };
  assert.equal(completeModuleDraft('draft', [recoloured], [], true).module?.colour, 'rose');
});

test('completing a module avoids colours already used by other completed modules', () => {
  const taken = moduleColours.slice(0, -1).map((colour, index) => ({ ...module, id: `m${index}`, code: `M${index}`, colour: colour.id }));
  const draft: ModuleDraft = { id: 'draft', code: 'NEW1000', title: '', colour: null };
  assert.equal(completeModuleDraft('draft', [...taken, draft], [], true).module?.colour, moduleColours.at(-1)!.id);
});

test('completing a module drops the code where codes are not used and reports validation errors', () => {
  const draft: ModuleDraft = { id: 'draft', code: 'CS1101S', title: 'Maths', colour: null };
  assert.equal(completeModuleDraft('draft', [draft], [], false).module?.code, '');
  assert.ok(completeModuleDraft('draft', [{ ...draft, title: ' ' }], [], false).error);
  assert.ok(completeModuleDraft('draft', [draft], [{ ...session, moduleId: 'draft', end: null }], true).error);
  assert.ok(completeModuleDraft('missing', [draft], [], true).error);
});

test('module codes and class types follow the education level', () => {
  assert.equal(usesModuleCodes('polytechnic'), true);
  assert.equal(usesModuleCodes('jc'), false);
  assert.deepEqual(classTypesFor('secondary'), ['Class', 'Lab', 'CCA']);
  assert.deepEqual(classTypesFor('unknown'), []);
});

test('a university with its own class types offers them, and any other university offers the level\'s', () => {
  assert.deepEqual(classTypesFor('university', 'nus'), ['Lecture', 'Tutorial', 'Lab', 'Recitation', 'Sectional', 'Seminar', 'Workshop', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'ntu'), ['Lecture', 'Tutorial', 'Lab', 'Seminar', 'Design', 'Project', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'smu'), ['Seminar', 'Workshop', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'sutd'), ['Lecture', 'Classroom', 'Studio', 'Lab', 'Remedial', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'sit'), ['Lecture', 'Tutorial', 'Lab', 'Workshop', 'Practical', 'Project', 'Seminar', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'suss'), ['Seminar', 'Lab', 'CCA']);
  assert.deepEqual(classTypesFor('university', 'others'), ['Lecture', 'Tutorial', 'Lab', 'CCA']);
  assert.deepEqual(classTypesFor('polytechnic', 'sp'), ['Lecture', 'Tutorial', 'Lab', 'CCA']);
});

test('a class offers no type, its level’s types, and keeps a saved type the level doesn’t offer', () => {
  assert.deepEqual(classTypeOptions(['Class', 'Lab'], ''), ['', 'Class', 'Lab']);
  assert.deepEqual(classTypeOptions(['Class', 'Lab'], 'Lab'), ['', 'Class', 'Lab']);
  assert.deepEqual(classTypeOptions(['Class', 'Lab'], 'Lecture'), ['', 'Class', 'Lab', 'Lecture']);
});

test('deleting a module says which contents go to the bin with it', () => {
  assert.equal(moduleDeletionMessage({ classes: 3, tasks: 5, events: 0 }), '3 weekly classes and 5 tasks will move to the bin with it.');
  assert.equal(moduleDeletionMessage({ classes: 0, tasks: 1, events: 0 }), '1 task will move to the bin with it.');
  assert.equal(moduleDeletionMessage({ classes: 3, tasks: 5, events: 2 }), '3 weekly classes, 5 tasks and 2 events will move to the bin with it.');
  assert.equal(moduleDeletionMessage({ classes: 0, tasks: 0, events: 0 }), 'It will move to the bin.');
});

test('selected weeks are listed, with runs of three or more shortened', () => {
  assert.equal(weeksLabel({ kind: 'selected', weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }), 'Weeks 3–13');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [3, 5, 7] }), 'Weeks 3, 5, 7');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [9, 3, 4, 5, 6] }), 'Weeks 3–6, 9');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [4, 5] }), 'Weeks 4, 5');
  assert.equal(weeksLabel({ kind: 'selected', weeks: [2] }), 'Week 2');
});

test('a class in selected weeks needs at least one week', () => {
  assert.ok(sessionError({ ...session, weeks: { kind: 'selected', weeks: [] } }, [], [module]));
  assert.equal(sessionError({ ...session, weeks: { kind: 'selected', weeks: [3] } }, [], [module]), null);
});

test('classes in weeks that never coincide do not overlap', () => {
  const selected = (id: string, weeks: number[]) => ({ ...session, id, weeks: { kind: 'selected' as const, weeks } });
  assert.equal(hasOverlaps([selected('a', [1, 3]), selected('b', [2, 4])]), false);
  assert.equal(hasOverlaps([selected('a', [1, 3]), selected('b', [3, 4])]), true);
  assert.equal(hasOverlaps([selected('a', [1, 3]), { ...session, id: 'b', weeks: { kind: 'even' } }]), false);
  assert.equal(hasOverlaps([selected('a', [1, 2]), { ...session, id: 'b', weeks: { kind: 'even' } }]), true);
  assert.equal(hasOverlaps([selected('a', [1, 3]), { ...session, id: 'b', weeks: { kind: 'all' } }]), true);
});

test('a class running past midnight is split into a part to 24:00 and a part from 00:00 the next day', () => {
  const night = { ...session, day: 'friday', start: 22 * 60, end: 2 * 60 };
  assert.equal(sessionError(night, [], [module]), null);
  const parts = splitOvernight(night, () => 'next', 13);
  assert.deepEqual(parts.map(part => [part.id, part.day, part.start, part.end]), [['session', 'friday', 1320, 1440], ['next', 'saturday', 0, 120]]);
  assert.deepEqual(splitOvernight(session, () => 'next', 13), [session]);
  assert.equal(sessionError({ ...session, end: 1440 }, [], [module]), null);
});

test('a class ending at 00:00 stays in one part that runs to 24:00', () => {
  const parts = splitOvernight({ ...session, day: 'friday', start: 22 * 60, end: 0 }, () => 'next', 13);
  assert.deepEqual(parts.map(part => [part.day, part.start, part.end]), [['friday', 1320, 1440]]);
});

test('after a Sunday class the next part is on Monday of the following week', () => {
  const night = { ...session, day: 'sunday', start: 23 * 60, end: 60 };
  const weeksOf = (weeks: SessionDraft['weeks']) => splitOvernight({ ...night, weeks }, () => 'next', 13)[1]?.weeks;
  assert.equal(splitOvernight(night, () => 'next', 13)[1].day, 'monday');
  assert.deepEqual(weeksOf({ kind: 'odd' }), { kind: 'even' });
  assert.deepEqual(weeksOf({ kind: 'even' }), { kind: 'odd' });
  assert.deepEqual(weeksOf({ kind: 'selected', weeks: [3, 13] }), { kind: 'selected', weeks: [4] });
  assert.equal(weeksOf({ kind: 'all' }) !== undefined, true);
  assert.equal(splitOvernight({ ...night, weeks: { kind: 'selected', weeks: [13] } }, () => 'next', 13).length, 1);
});

test('a class running past midnight overlaps the next day\'s early class', () => {
  const night = { ...session, id: 'night', day: 'friday', start: 23 * 60, end: 60 };
  const early = { ...session, id: 'early', day: 'saturday', start: 0, end: 90 };
  assert.equal(hasOverlaps([night, early]), true);
  assert.equal(hasOverlaps([night, { ...early, start: 60, end: 120 }]), false);
});

test('the two slots of an overnight class join into one class, and splitting it again gives the same slots back', () => {
  const night = { ...session, day: 'friday', start: 22 * 60, end: 2 * 60, location: 'Hall', type: 'Lab' };
  const slots = splitOvernight(night, () => 'next', 13);
  const monday = { ...session, id: 'monday-class' };
  const joined = joinOvernight([...slots, monday], 13);
  assert.deepEqual(joined.sessions.map(item => [item.id, item.day, item.start, item.end]), [[night.id, 'friday', 1320, 120], [monday.id, 'monday', 600, 660]]);
  assert.deepEqual(joined.partners, { session: 'next' });
  assert.deepEqual(splitOvernight(joined.sessions[0], () => joined.partners[joined.sessions[0].id], 13), slots);
});

test('slots that are not the same class stay separate', () => {
  const first = { ...session, id: 'a', day: 'friday', start: 22 * 60, end: 1440, type: 'Lab' };
  const second = { ...session, id: 'b', day: 'saturday', start: 0, end: 120, type: 'Lab' };
  for (const other of [{ ...second, type: 'Lecture' }, { ...second, location: 'Elsewhere' }, { ...second, day: 'sunday' }, { ...second, moduleId: 'other' }, { ...second, weeks: { kind: 'odd' as const } }]) {
    assert.equal(joinOvernight([first, other], 13).sessions.length, 2);
  }
});

test('a Sunday class joins the Monday slot of the following week', () => {
  const slots = splitOvernight({ ...session, day: 'sunday', start: 23 * 60, end: 60, weeks: { kind: 'odd' } }, () => 'next', 13);
  const joined = joinOvernight(slots, 13);
  assert.deepEqual(joined.sessions.map(item => [item.day, item.start, item.end, item.weeks]), [['sunday', 1380, 60, { kind: 'odd' }]]);
});

test('a slot running to midnight on its own is shown as ending at 00:00', () => {
  const alone = { ...session, start: 22 * 60, end: 1440 };
  assert.equal(joinOvernight([alone], 13).sessions[0].end, 0);
  assert.equal(joinOvernight([{ ...alone, start: 0 }], 13).sessions[0].end, 1440);
});

const modules: ModuleDraft[] = [{ id: 'm', code: 'CS1', title: '', colour: null }];
const classSession = (id: string, overrides: Partial<SessionDraft> = {}): SessionDraft =>
  ({ id, moduleId: 'm', day: 'monday', start: 600, end: 660, location: '', type: 'Lecture', group: '1', weeks: { kind: 'all' }, ...overrides });
const ids = () => { let count = 0; return () => `new-${++count}`; };

test('a class is found from its slot, and a class past midnight from either of its two slots', () => {
  const stored = [classSession('lecture'), classSession('late', { day: 'friday', start: 1320, end: 1440 }), classSession('late-2', { day: 'saturday', start: 0, end: 120 })];
  assert.equal(classToEdit('lecture', stored, 13)?.session.id, 'lecture');
  for (const slot of ['late', 'late-2']) {
    const found = classToEdit(slot, stored, 13);
    assert.equal(found?.session.id, 'late');
    assert.equal(found?.session.end, 120);
    assert.equal(found?.partnerId, 'late-2');
  }
  assert.equal(classToEdit('gone', stored, 13), null);
});

test('an edited class is saved over its own slot', () => {
  const stored = [classSession('lecture'), classSession('tutorial', { day: 'tuesday', type: 'Tutorial' })];
  const result = classEditResult(classSession('lecture', { location: 'LT1', end: 720 }), null, stored, modules, 13, ids());
  assert.deepEqual(result, { slots: [classSession('lecture', { location: 'LT1', end: 720 })], removedIds: [] });
});

test('a class moved past midnight keeps its second slot, and one shortened to end by midnight drops it', () => {
  const stored = [classSession('late', { day: 'friday', start: 1320, end: 1440 }), classSession('late-2', { day: 'saturday', start: 0, end: 120 })];
  const longer = classEditResult(classSession('late', { day: 'friday', start: 1320, end: 180 }), 'late-2', stored, modules, 13, ids());
  assert.ok('slots' in longer);
  assert.deepEqual(longer.slots.map(slot => [slot.id, slot.day, slot.start, slot.end]), [['late', 'friday', 1320, 1440], ['late-2', 'saturday', 0, 180]]);
  assert.deepEqual(longer.removedIds, []);
  const shorter = classEditResult(classSession('late', { day: 'friday', start: 1320, end: 0 }), 'late-2', stored, modules, 13, ids());
  assert.ok('slots' in shorter);
  assert.deepEqual(shorter.slots.map(slot => slot.id), ['late']);
  assert.deepEqual(shorter.removedIds, ['late-2']);
});

test('a class moved to run past midnight gets a second slot', () => {
  const result = classEditResult(classSession('lecture', { start: 1320, end: 120 }), null, [classSession('lecture')], modules, 13, ids());
  assert.ok('slots' in result);
  assert.deepEqual(result.slots.map(slot => [slot.id, slot.day]), [['lecture', 'monday'], ['new-1', 'tuesday']]);
});

test('an edit that matches another class or has no valid times is refused', () => {
  const stored = [classSession('lecture'), classSession('other', { day: 'tuesday' })];
  assert.ok('error' in classEditResult(classSession('lecture', { day: 'tuesday' }), null, stored, modules, 13, ids()));
  assert.ok('error' in classEditResult(classSession('lecture', { end: 600 }), null, stored, modules, 13, ids()));
  assert.ok('error' in classEditResult(classSession('lecture', { start: null }), null, stored, modules, 13, ids()));
});

test('a class selected for every teaching week opens as every week, and one missing a week keeps its selection', () => {
  const every = Array.from({ length: 13 }, (_, index) => index + 1);
  assert.deepEqual(classToEdit('a', [classSession('a', { weeks: { kind: 'selected', weeks: every } })], 13)?.session.weeks, { kind: 'all' });
  const partial = { kind: 'selected' as const, weeks: every.slice(1) };
  assert.deepEqual(classToEdit('a', [classSession('a', { weeks: partial })], 13)?.session.weeks, partial);
});
