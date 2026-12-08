import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handbookNameError } from '../../src/shared/features/handbooks/handbookName';

test('a Handbook name made only of spaces is reported as missing', () => {
  assert.equal(handbookNameError('   '), 'Enter a Handbook name.');
  assert.equal(handbookNameError(''), 'Enter a Handbook name.');
  assert.equal(handbookNameError(' AY2026/27 · Semester 1 '), null);
});
