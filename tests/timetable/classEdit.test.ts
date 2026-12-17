import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classEditResult, classToEdit } from '../../src/shared/features/timetable/classEdit';
import type { ModuleDraft, SessionDraft } from '../../src/shared/features/timetable/timetableDraft';

const modules: ModuleDraft[] = [{ id: 'm', code: 'CS1', title: '', colour: null }];
const session = (id: string, overrides: Partial<SessionDraft> = {}): SessionDraft =>
  ({ id, moduleId: 'm', day: 'monday', start: 600, end: 660, location: '', type: 'Lecture', group: '1', weeks: { kind: 'all' }, ...overrides });
const ids = () => { let count = 0; return () => `new-${++count}`; };

test('a class is found from its slot, and a class past midnight from either of its two slots', () => {
  const stored = [session('lecture'), session('late', { day: 'friday', start: 1320, end: 1440 }), session('late-2', { day: 'saturday', start: 0, end: 120 })];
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
  const stored = [session('lecture'), session('tutorial', { day: 'tuesday', type: 'Tutorial' })];
  const result = classEditResult(session('lecture', { location: 'LT1', end: 720 }), null, stored, modules, 13, ids());
  assert.deepEqual(result, { slots: [session('lecture', { location: 'LT1', end: 720 })], removedIds: [] });
});

test('a class moved past midnight keeps its second slot, and one shortened to end by midnight drops it', () => {
  const stored = [session('late', { day: 'friday', start: 1320, end: 1440 }), session('late-2', { day: 'saturday', start: 0, end: 120 })];
  const longer = classEditResult(session('late', { day: 'friday', start: 1320, end: 180 }), 'late-2', stored, modules, 13, ids());
  assert.ok('slots' in longer);
  assert.deepEqual(longer.slots.map(slot => [slot.id, slot.day, slot.start, slot.end]), [['late', 'friday', 1320, 1440], ['late-2', 'saturday', 0, 180]]);
  assert.deepEqual(longer.removedIds, []);
  const shorter = classEditResult(session('late', { day: 'friday', start: 1320, end: 0 }), 'late-2', stored, modules, 13, ids());
  assert.ok('slots' in shorter);
  assert.deepEqual(shorter.slots.map(slot => slot.id), ['late']);
  assert.deepEqual(shorter.removedIds, ['late-2']);
});

test('a class moved to run past midnight gets a second slot', () => {
  const result = classEditResult(session('lecture', { start: 1320, end: 120 }), null, [session('lecture')], modules, 13, ids());
  assert.ok('slots' in result);
  assert.deepEqual(result.slots.map(slot => [slot.id, slot.day]), [['lecture', 'monday'], ['new-1', 'tuesday']]);
});

test('an edit that matches another class or has no valid times is refused', () => {
  const stored = [session('lecture'), session('other', { day: 'tuesday' })];
  assert.ok('error' in classEditResult(session('lecture', { day: 'tuesday' }), null, stored, modules, 13, ids()));
  assert.ok('error' in classEditResult(session('lecture', { end: 600 }), null, stored, modules, 13, ids()));
  assert.ok('error' in classEditResult(session('lecture', { start: null }), null, stored, modules, 13, ids()));
});

test('a class selected for every teaching week opens as every week, and one missing a week keeps its selection', () => {
  const every = Array.from({ length: 13 }, (_, index) => index + 1);
  assert.deepEqual(classToEdit('a', [session('a', { weeks: { kind: 'selected', weeks: every } })], 13)?.session.weeks, { kind: 'all' });
  const partial = { kind: 'selected' as const, weeks: every.slice(1) };
  assert.deepEqual(classToEdit('a', [session('a', { weeks: partial })], 13)?.session.weeks, partial);
});
