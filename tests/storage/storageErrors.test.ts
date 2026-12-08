import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStorageFullError } from '../../src/shared/data/sqlite/storageErrors';

test('full storage is recognised from a result code, an extended code, a message or inside a failed rollback', () => {
  assert.equal(isStorageFullError(Object.assign(new Error('write failed'), { code: 13 })), true);
  assert.equal(isStorageFullError(Object.assign(new Error('write failed'), { errcode: 13 })), true);
  assert.equal(isStorageFullError(new Error('database or disk is full')), true);
  assert.equal(isStorageFullError(new AggregateError([new Error('SQLITE_FULL'), new Error('no transaction')], 'rollback failed')), true);
});

test('other failures are not reported as full storage', () => {
  assert.equal(isStorageFullError(Object.assign(new Error('locked'), { code: 5 })), false);
  assert.equal(isStorageFullError(new Error('Invalid record data')), false);
  assert.equal(isStorageFullError('database or disk is full'), false);
});
