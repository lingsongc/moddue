import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HandbookRecord } from '../../src/shared/features/academic/domain/academicRecords';
import { duplicateHandbook, handoverFrom } from '../../src/shared/features/handbooks/setupWarnings';

const current: HandbookRecord = {
  schemaVersion: 1, id: 'current', appDataId: 'workspace', name: 'AY2026/27 · Semester 1', educationLevel: 'university', studyYear: 2,
  academicPeriod: 'semester-1', academicYear: '2026/27', institution: 'nus', programmeOrLevel: null,
  startDate: '2026-08-03', endDate: '2027-01-10', teachingPeriod: null, specialWeeks: [],
};

test('a Handbook for the same school, academic year and period is reported as a duplicate', () => {
  const draft = { id: 'draft', educationLevel: 'university', institution: 'nus', academicYear: '2026/27', academicPeriod: 'semester-1' } as const;
  assert.equal(duplicateHandbook([current], draft)?.name, 'AY2026/27 · Semester 1');
  assert.equal(duplicateHandbook([current], { ...draft, academicPeriod: 'semester-2' }), undefined);
  assert.equal(duplicateHandbook([current], { ...draft, institution: 'ntu' }), undefined);
  assert.equal(duplicateHandbook([current], { ...draft, id: 'current' }), undefined);
});

test('a new Handbook joins, leaves a gap after or overlaps the current Handbook', () => {
  assert.deepEqual(handoverFrom(current, '2027-01-11'), { kind: 'joins', name: 'AY2026/27 · Semester 1', end: '2027-01-10', days: 0 });
  assert.deepEqual(handoverFrom(current, '2027-01-18'), { kind: 'gap', name: 'AY2026/27 · Semester 1', end: '2027-01-10', days: 7 });
  assert.deepEqual(handoverFrom(current, '2027-01-04'), { kind: 'overlap', name: 'AY2026/27 · Semester 1', end: '2027-01-10', days: 7 });
});

test('there is no handover without a current Handbook, a start date, or when the new Handbook comes first', () => {
  assert.equal(handoverFrom(null, '2027-01-11'), null);
  assert.equal(handoverFrom(current, ''), null);
  assert.equal(handoverFrom(current, '2026-01-12'), null);
});
