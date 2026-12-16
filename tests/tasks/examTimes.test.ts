import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExamEnd, examTimesError } from '../../src/shared/features/tasks/domain/examTimes';

test('the default exam end is two hours after the start', () => {
  assert.equal(defaultExamEnd('09:00'), '11:00');
  assert.equal(defaultExamEnd('13:30'), '15:30');
});

test('the default exam end stops at 23:59 for a late start', () => {
  assert.equal(defaultExamEnd('22:30'), '23:59');
  assert.equal(defaultExamEnd('23:59'), '23:59');
});

test('an exam must end after it starts', () => {
  assert.equal(examTimesError('09:00', '11:00'), null);
  assert.equal(examTimesError('09:00', '09:00'), 'The end must be after the start.');
  assert.equal(examTimesError('11:00', '09:00'), 'The end must be after the start.');
});
