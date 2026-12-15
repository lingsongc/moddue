import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSetupDraft } from '../../src/shared/features/handbooks/setupDraft';

const draft = {
  version: 1, step: 2, level: 'university', schoolId: 'nus', period: 'semester-2', study: '2', year: '2026', customName: null,
  dates: {
    key: 'estimate', handbook: ['2027-01-11', '2027-08-01'], teaching: ['2027-01-11', '2027-05-08'],
    specialWeeks: [{ kind: 'recess', label: 'Recess', start: '2027-02-20', end: '2027-02-28' }],
  },
};

test('a stored setup draft is resumed as it was saved', () => {
  assert.deepEqual(parseSetupDraft(draft), draft);
  assert.deepEqual(parseSetupDraft({ ...draft, year: '20', customName: 'My semester' }), { ...draft, year: '20', customName: 'My semester' });
});

test('a stored draft that does not match is ignored', () => {
  assert.equal(parseSetupDraft(null), null);
  assert.equal(parseSetupDraft({ ...draft, version: 2 }), null);
  assert.equal(parseSetupDraft({ ...draft, step: 4 }), null);
  assert.equal(parseSetupDraft({ ...draft, level: 'polytechnic' }), null);
  assert.equal(parseSetupDraft({ ...draft, dates: { ...draft.dates, specialWeeks: [{ kind: 'holiday', label: 'x', start: '', end: '' }] } }), null);
});

test('a stored draft with a date the date fields cannot read is ignored, but unpicked dates are kept', () => {
  assert.equal(parseSetupDraft({ ...draft, dates: { ...draft.dates, handbook: ['x', ''] } }), null);
  assert.equal(parseSetupDraft({ ...draft, dates: { ...draft.dates, teaching: ['2027-02-30', '2027-05-08'] } }), null);
  assert.equal(parseSetupDraft({ ...draft, dates: { ...draft.dates, specialWeeks: [{ kind: 'recess', label: 'Recess', start: 'soon', end: '' }] } }), null);
  const unpicked = { ...draft, dates: { ...draft.dates, handbook: ['', ''] as [string, string] } };
  assert.deepEqual(parseSetupDraft(unpicked), unpicked);
});
