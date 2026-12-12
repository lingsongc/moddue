import assert from 'node:assert/strict';
import { test } from 'node:test';
import { academicTerminology, academicPeriodsFor, institutionFor, schoolFor, type InstitutionLevel, type SchoolId } from '../../src/shared/features/handbooks/schools';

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

for (const level of ['secondary', 'jc'] as const) {
  test(`${level} uses Class and Classes in labels, counts and notices`, () => {
    const text = academicTerminology(level);
    assert.equal(text('Module'), 'Class');
    assert.equal(text('Modules'), 'Classes');
    assert.equal(text('1 module · 2 modules'), '1 class · 2 classes');
    assert.equal(text('Module Title'), 'Class Title');
    assert.equal(text('Couldn’t save this module.'), 'Couldn’t save this class.');
    assert.equal(text('Module filters'), 'Class filters');
  });
}

for (const level of ['polytechnic', 'university'] as const) {
  test(`${level} retains Module and Modules wording`, () => {
    const text = academicTerminology(level);
    assert.equal(text('Modules'), 'Modules');
    assert.equal(text('Module Code'), 'Module Code');
    assert.equal(text('1 module · 2 modules'), '1 module · 2 modules');
  });
}

test('unselected education levels use Class wording without rewriting parts of words', () => {
  assert.equal(academicTerminology(null)('Modules'), 'Classes');
  assert.equal(academicTerminology(undefined)('Module'), 'Class');
  assert.equal(academicTerminology('secondary')('submodules moduleId'), 'submodules moduleId');
});
