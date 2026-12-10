import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canonicalTimeZone, moduleToRecord, recordToModule, sessionToSlot, slotToSession, timetableContent, withModuleDetails } from '../../src/shared/features/timetable/timetableRecords';
import type { SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

const scope = { appDataId: 'workspace', handbookId: 'handbook', timetableId: 'timetable', timezone: 'Asia/Singapore' };

test('a typed timezone is stored in its canonical spelling, and an unknown one is rejected', () => {
  assert.equal(canonicalTimeZone(' asia/singapore '), 'Asia/Singapore');
  assert.equal(canonicalTimeZone('Europe/London'), 'Europe/London');
  assert.equal(canonicalTimeZone('Mars/Olympus'), null);
  assert.equal(canonicalTimeZone('  '), null);
});

test('blank module text is stored as null and comes back as empty text', () => {
  const record = moduleToRecord({ id: 'm', code: ' CS2040S ', title: '  ', colour: 'sky' }, scope);
  assert.equal(record.code, 'CS2040S');
  assert.equal(record.name, null);
  assert.deepEqual(recordToModule(record), { id: 'm', code: 'CS2040S', title: '', colour: 'sky' });
});

test('editing a module’s details replaces its code, title and colour and keeps the rest of the record', () => {
  const record = moduleToRecord({ id: 'm', code: 'CS2040S', title: 'Data Structures', colour: 'sky' }, scope);
  const edited = withModuleDetails(record, { id: 'm', code: ' CS2040C ', title: ' ', colour: 'rose' });
  assert.deepEqual(edited, { ...record, code: 'CS2040C', name: null, colour: 'rose' });
});

test('a class becomes a weekly slot in the editor timezone and converts back unchanged', () => {
  const session: SessionDraft = { id: 's', moduleId: 'm', day: 'thursday', start: 13 * 60 + 30, end: 15 * 60, location: 'COM1-B110', type: 'Lab', group: '' };
  const slot = sessionToSlot(session, scope);
  assert.equal(slot.weekday, 'THU');
  assert.equal(slot.startTime, '13:30');
  assert.equal(slot.endTime, '15:00');
  assert.equal(slot.classNumber, null);
  assert.deepEqual(slot.weekPattern, { kind: 'all' });
  assert.deepEqual(slotToSession(slot), { ...session, weeks: { kind: 'all' } });
});

test('a class’s weeks are stored as its week pattern and come back unchanged', () => {
  const session: SessionDraft = { id: 's', moduleId: 'm', day: 'friday', start: 600, end: 720, location: '', type: 'Tutorial', group: '', weeks: { kind: 'odd' } };
  const slot = sessionToSlot(session, scope);
  assert.deepEqual(slot.weekPattern, { kind: 'odd' });
  assert.deepEqual(slotToSession(slot), session);
  assert.deepEqual(slotToSession({ ...slot, weekPattern: { kind: 'selected', weeks: [2, 4] } }).weeks, { kind: 'selected', weeks: [2, 4] });
  assert.deepEqual(slotToSession({ ...slot, weekPattern: null }).weeks, { kind: 'all' });
});

test('the timetable asks for a Handbook when none is open and is empty until a class is saved', () => {
  assert.deepEqual(timetableContent(null), { status: 'no-handbook' });
  assert.deepEqual(timetableContent({ modules: [], slots: [] }), { status: 'setup-incomplete' });
  const module = moduleToRecord({ id: 'm', code: 'CS2040S', title: '', colour: 'sky' }, scope);
  assert.deepEqual(timetableContent({ modules: [{ record: module }], slots: [] }), { status: 'empty' });
});

test('saved modules and classes fill the timetable', () => {
  const module = moduleToRecord({ id: 'm', code: 'CS2040S', title: '', colour: 'sky' }, scope);
  const session: SessionDraft = { id: 's', moduleId: 'm', day: 'monday', start: 600, end: 720, location: '', type: 'Lecture', group: '', weeks: { kind: 'all' } };
  const content = timetableContent({ modules: [{ record: module }], slots: [{ record: sessionToSlot(session, scope) }] });
  assert.deepEqual(content, { status: 'ready', modules: [recordToModule(module)], sessions: [session] });
});
