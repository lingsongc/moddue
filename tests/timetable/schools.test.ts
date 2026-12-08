import assert from 'node:assert/strict';
import { test } from 'node:test';
import { academicPeriodsFor, institutionFor, schoolFor, type InstitutionLevel, type SchoolId } from '../../src/shared/features/handbooks/schools';

const periodIds = (level: InstitutionLevel, school: SchoolId) => academicPeriodsFor(schoolFor(level, school)).map(period => period.id);

test('each school offers only the academic periods it uses', () => {
  assert.deepEqual(periodIds('university', 'nus'), ['semester-1', 'semester-2']);
  assert.deepEqual(periodIds('university', 'suss'), ['semester-1', 'semester-2']);
  assert.deepEqual(periodIds('university', 'sit'), ['trimester-1', 'trimester-2', 'trimester-3']);
  assert.deepEqual(periodIds('university', 'others'), ['semester-1', 'semester-2', 'trimester-1', 'trimester-2', 'trimester-3']);
  assert.deepEqual(periodIds('polytechnic', 'rp'), ['semester-1', 'semester-2']);
  assert.deepEqual(periodIds('polytechnic', 'others'), ['semester-1', 'semester-2']);
});

test('schools belong to their own education level', () => {
  assert.equal(schoolFor('polytechnic', 'nus'), undefined);
  assert.equal(schoolFor('university', 'sp'), undefined);
  assert.equal(schoolFor('secondary', 'others'), undefined);
});

test('Others is saved with no institution', () => {
  assert.equal(institutionFor('ntu'), 'ntu');
  assert.equal(institutionFor('nyp'), 'nyp');
  assert.equal(institutionFor('others'), null);
});
