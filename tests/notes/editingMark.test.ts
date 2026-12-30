import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStillEditing } from '../../src/shared/features/notes/editor/editingMark';

const element = (isText: boolean) => ({ matches: () => isText }) as unknown as Element;
const [text, toolbarButton, outside] = [element(true), element(false), element(false)];
const editor = (hasOpenMenu: boolean) => ({ contains: (node: Element) => node === text || node === toolbarButton,
  querySelector: () => hasOpenMenu ? toolbarButton : null }) as unknown as Element;

test('pressing the toolbar or opening its menus never starts editing the text', () => {
  assert.equal(isStillEditing(false, editor(false), toolbarButton), false);
  assert.equal(isStillEditing(false, editor(true), outside), false);
});

test('editing lasts through the toolbar and its menus, and ends when focus leaves the note', () => {
  assert.equal(isStillEditing(false, editor(false), text), true);
  assert.equal(isStillEditing(true, editor(false), toolbarButton), true);
  assert.equal(isStillEditing(true, editor(true), outside), true);
  assert.equal(isStillEditing(true, editor(false), outside), false);
  assert.equal(isStillEditing(true, editor(false), null), false);
});
