import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { moduleError, sessionError, hasOverlaps, assignModuleColour, moduleColours, moduleSetupError, type ModuleDraft, type SessionDraft } from '../../src/features/timetable/timetableDraft';

const module: ModuleDraft = { id: 'module', code: 'CS1101S', title: '', colour: 'primary' };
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

test('sessions need a known module, weekday and valid same-day time range', () => {
  assert.equal(sessionError(session, [], [module]), null);
  for (const change of [{ moduleId: '' }, { day: '' }, { start: NaN }, { start: -1 }, { end: 1440 }, { end: 600 }, { end: 599 }]) {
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
  assert.equal(moduleSetupError(module, [module], [{ ...session, moduleId: 'other', end: NaN }], true), null);
});


test('module colours reserve the app primary colour for interface actions', () => {
  assert.ok(moduleColours.every(colour => colour.id !== 'primary'));
  for (const code of ['CS1101S', 'MA1521', 'GEA1000', 'Mathematics']) {
    assert.notEqual(assignModuleColour(code, []), 'primary');
  }
});
