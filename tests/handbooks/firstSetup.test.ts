import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFirstSetup } from '../../src/shared/features/handbooks/firstSetup';

test('first setup is needed only when the device has no Handbook to open', async () => {
  assert.equal(await checkFirstSetup(async () => false), 'needed');
  assert.equal(await checkFirstSetup(async () => true), 'not-needed');
});

test('a device that cannot read its Handbooks opens the app instead of first setup', async () => {
  assert.equal(await checkFirstSetup(async () => { throw new Error('storage unavailable'); }), 'not-needed');
});
