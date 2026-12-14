import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDate } from '@internationalized/date';
import type { HandbookRecord } from '../../src/shared/features/academic/domain/academicRecords';
import { handbookTimeline } from '../../src/shared/features/handbooks/handbookTimeline';

// A ten-day Handbook, so one day is a tenth of the line.
const handbook: HandbookRecord = {
  schemaVersion: 1, id: 'h', appDataId: 'w', name: 'Short', educationLevel: 'university', studyYear: 2,
  academicPeriod: 'semester-2', academicYear: '2026/27', institution: 'nus', programmeOrLevel: null,
  startDate: '2027-01-01', endDate: '2027-01-10', teachingPeriod: { start: '2027-01-01', end: '2027-01-08' },
  specialWeeks: [{ kind: 'recess', start: '2027-01-04', end: '2027-01-05' }],
};
const timeline = (change: Partial<HandbookRecord> = {}, today = '2027-01-01') => handbookTimeline({ ...handbook, ...change }, parseDate(today));

test('teaching and special weeks take their share of the Handbook, counting their last day', () => {
  assert.deepEqual(timeline()?.parts, [
    { kind: 'teaching', label: 'Teaching', from: 0, to: .8 },
    { kind: 'special', label: 'Recess', from: .3, to: .5 },
  ]);
});

test('a Handbook without both dates, or with its end first, has no timeline', () => {
  assert.equal(timeline({ startDate: null }), null);
  assert.equal(timeline({ endDate: null }), null);
  assert.equal(timeline({ endDate: '2026-12-31' }), null);
});

test('dates outside the Handbook are cut to it, and missing ones are left out', () => {
  assert.deepEqual(timeline({ teachingPeriod: null, specialWeeks: [] })?.parts, []);
  assert.deepEqual(timeline({ teachingPeriod: { start: '2026-12-01', end: '2027-03-01' }, specialWeeks: [{ kind: 'recess', start: '2027-02-01', end: '2027-02-07' }] })?.parts,
    [{ kind: 'teaching', label: 'Teaching', from: 0, to: 1 }]);
});

test('today is marked only during the Handbook, including its first and last days', () => {
  assert.equal(timeline({}, '2026-12-31')?.today, null);
  assert.equal(timeline({}, '2027-01-11')?.today, null);
  const first = timeline({}, '2027-01-01')!.today!, last = timeline({}, '2027-01-10')!.today!;
  assert.ok(first >= 0 && first < last && last <= 1);
});
