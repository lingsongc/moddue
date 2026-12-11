import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HandbookRecord } from '../../src/shared/features/academic/domain/academicRecords';
import { formatRange, handbookContext, handbookDates, handbookSummary } from '../../src/shared/features/handbooks/handbookDisplay';

const nus: HandbookRecord = {
  schemaVersion: 1, id: 'h', appDataId: 'w', name: 'AY2026/27 · Semester 2', educationLevel: 'university', studyYear: 2,
  academicPeriod: 'semester-2', academicYear: '2026/27', institution: 'nus', programmeOrLevel: null,
  startDate: '2027-01-11', endDate: '2027-08-01', teachingPeriod: { start: '2027-01-11', end: '2027-05-08' },
  specialWeeks: [{ kind: 'recess', start: '2027-02-20', end: '2027-02-28' }],
};
const secondary: HandbookRecord = { ...nus, educationLevel: 'secondary', institution: null, academicPeriod: null, academicYear: '2026', studyYear: 3 };

test('a card names the school and year of study, or the school level', () => {
  assert.equal(handbookContext(nus), 'NUS · Year 2');
  assert.equal(handbookContext({ ...nus, institution: null }), 'University · Year 2');
  assert.equal(handbookContext({ ...nus, educationLevel: 'polytechnic', institution: 'tp', studyYear: 1 }), 'TP · Year 1');
  assert.equal(handbookContext(secondary), 'Secondary 3');
  assert.equal(handbookContext({ ...secondary, educationLevel: 'jc', studyYear: 1 }), 'JC 1');
});

test('date ranges write the year once and drop a repeated month, and a missing date shows none', () => {
  assert.equal(formatRange('2026-08-03', '2027-01-10'), '3 Aug 2026 - 10 Jan 2027');
  assert.equal(formatRange('2026-11-21', '2026-12-05'), '21 Nov - 5 Dec 2026');
  assert.equal(formatRange('2026-09-19', '2026-09-27'), '19 - 27 Sep 2026');
  assert.equal(formatRange(null, '2027-08-01'), null);
});

test('the details summary names the school, academic period and year of study, or the school level and year', () => {
  assert.equal(handbookSummary(nus), 'NUS · Semester 2 · Year 2');
  assert.equal(handbookSummary({ ...nus, educationLevel: 'polytechnic', institution: 'tp', academicPeriod: 'semester-1' }), 'TP · April Semester · Year 2');
  assert.equal(handbookSummary(secondary), 'Secondary 3 · 2026');
});

test('the details dates list the Handbook and teaching periods, then special weeks under the school’s names', () => {
  assert.deepEqual(handbookDates(nus), [
    { label: 'Handbook', range: '11 Jan - 1 Aug 2027' },
    { label: 'Teaching', range: '11 Jan - 8 May 2027' },
    { label: 'Recess', range: '20 - 28 Feb 2027' },
  ]);
  assert.deepEqual(handbookDates({ ...secondary, teachingPeriod: null, specialWeeks: [] }).map(date => date.label), ['Handbook']);
});
