import assert from 'node:assert/strict';
import { test } from 'node:test';
import { academicTerminology } from '../../src/shared/features/handbooks/academicTerminology';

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
