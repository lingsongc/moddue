import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasUnfinishedParts } from '../../src/shared/components/Fields/unfinishedParts';

// A form whose field shows these date or time parts; an empty part has no value.
const form = (...parts: (number | null)[]) => ({ querySelectorAll: (selector: string) => selector === '#field [role="spinbutton"]'
  ? parts.map(value => ({ hasAttribute: (name: string) => name === 'aria-valuenow' && value !== null })) : [] }) as unknown as ParentNode;

test('a date or time is unfinished only while some of its parts are filled', () => {
  assert.equal(hasUnfinishedParts(form(null, 12, 2027), 'field'), true);
  assert.equal(hasUnfinishedParts(form(10, 12, 2027), 'field'), false);
  assert.equal(hasUnfinishedParts(form(null, null, null), 'field'), false);
  assert.equal(hasUnfinishedParts(form(), 'field'), false);
  assert.equal(hasUnfinishedParts(null, 'field'), false);
});
