import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFirstSetup } from '../../src/shared/features/handbooks/firstSetup';

test('first setup is needed only when the device has no Handbook', async () => {
  assert.equal(await checkFirstSetup(async () => 0), 'needed');
  assert.equal(await checkFirstSetup(async () => 2), 'not-needed');
});

test('a device that cannot read its Handbooks opens the app instead of first setup', async () => {
  assert.equal(await checkFirstSetup(async () => { throw new Error('storage unavailable'); }), 'not-needed');
});
