import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextHandbookDetails } from '../../src/shared/features/handbooks/handbookPrefill';

const university = { educationLevel: 'university', institution: 'nus', academicPeriod: 'semester-1', academicYear: '2026/27', studyYear: 2 } as const;

test('a New Handbook moves on to the next semester of the same academic year', () => {
  assert.deepEqual(nextHandbookDetails(university),
    { level: 'university', schoolId: 'nus', period: 'semester-2', studyYear: 2, startingYear: 2026 });
});

test('after the last period, a New Handbook starts the next academic year and year of study', () => {
  assert.deepEqual(nextHandbookDetails({ ...university, academicPeriod: 'semester-2' }),
    { level: 'university', schoolId: 'nus', period: 'semester-1', studyYear: 3, startingYear: 2027 });
});

test('SUTD moves from Trimester 2 to Trimester 3, which opens its academic year', () => {
  assert.deepEqual(nextHandbookDetails({ ...university, institution: 'sutd', academicPeriod: 'trimester-3' }),
    { level: 'university', schoolId: 'sutd', period: 'trimester-1', studyYear: 2, startingYear: 2026 });
  assert.deepEqual(nextHandbookDetails({ ...university, institution: 'sutd', academicPeriod: 'trimester-2' }),
    { level: 'university', schoolId: 'sutd', period: 'trimester-3', studyYear: 3, startingYear: 2027 });
});

test('Others keeps to the semester or trimester calendar the current Handbook used', () => {
  assert.equal(nextHandbookDetails({ ...university, institution: null, academicPeriod: 'trimester-1' }).period, 'trimester-2');
  assert.equal(nextHandbookDetails({ ...university, institution: null, academicPeriod: 'semester-2' }).period, 'semester-1');
  assert.equal(nextHandbookDetails({ ...university, institution: null }).schoolId, 'others');
});

test('polytechnic Handbooks keep their polytechnic', () => {
  assert.deepEqual(nextHandbookDetails({ ...university, educationLevel: 'polytechnic', institution: 'tp', academicPeriod: 'semester-2', studyYear: 1 }),
    { level: 'polytechnic', schoolId: 'tp', period: 'semester-1', studyYear: 2, startingYear: 2027 });
});

test('school Handbooks move on to the next calendar year and school level', () => {
  const next = nextHandbookDetails({ educationLevel: 'secondary', institution: null, academicPeriod: null, academicYear: '2026', studyYear: 3 });
  assert.equal(next.level, 'secondary');
  assert.equal(next.studyYear, 4);
  assert.equal(next.startingYear, 2027);
});

test('the year of study stays at the level’s last year', () => {
  assert.equal(nextHandbookDetails({ educationLevel: 'jc', institution: null, academicPeriod: null, academicYear: '2026', studyYear: 2 }).studyYear, 2);
  assert.equal(nextHandbookDetails({ ...university, educationLevel: 'polytechnic', institution: 'sp', academicPeriod: 'semester-2', studyYear: 3 }).studyYear, 3);
});
