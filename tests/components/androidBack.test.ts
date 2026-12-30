import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { closeOverlay } from '../../src/app/androidBack';

class KeyEvent extends Event {
  readonly key: string;
  constructor(type: string, { key, ...init }: KeyboardEventInit) { super(type, init); this.key = key ?? ''; }
}
// A stand-in for an element on screen: what it is in, what it holds, and the keys it got.
function element({ role = 'listbox', dialog, holds = [] }: { role?: string; dialog?: object; holds?: object[] } = {}) {
  const target = Object.assign(new EventTarget(), { role, keys: [] as string[], getClientRects: () => [{}], closest: () => role === 'dialog' ? target : dialog ?? null,
    contains: (other: object) => other === target || holds.includes(other) });
  target.addEventListener('keydown', event => target.keys.push((event as KeyEvent).key));
  return target;
}
function page(open: { role: string }[], focused: object, body?: object) {
  Object.assign(globalThis, { KeyboardEvent: KeyEvent, document: { body, activeElement: focused, querySelectorAll: (selector: string) => open.filter(({ role }) => selector.includes(`[role=${role}]`)) } });
}
afterEach(() => { for (const name of ['document', 'KeyboardEvent']) Reflect.deleteProperty(globalThis, name); });

test('with nothing open, Back is left to go to the previous page', () => {
  page([], element());
  assert.equal(closeOverlay(), false);
});

test('Back closes a sheet, not the list with chosen items inside it', () => {
  const row = element();
  const sheet = element({ role: 'dialog', holds: [row] });
  const list = element({ dialog: sheet, holds: [row] });
  page([sheet, list], row);
  assert.equal(closeOverlay(), true);
  assert.deepEqual([sheet.keys, list.keys, row.keys], [['Escape'], [], []]);
});

test('a message on screen doesn’t hold Back up', () => {
  page([element({ role: 'alertdialog' })], element());
  assert.equal(closeOverlay(), false);
});

test('Back closes a list of files offered while typing, which leaves focus in the text', () => {
  const text = element();
  page([element()], text);
  assert.equal(closeOverlay(), true);
  assert.deepEqual(text.keys, ['Escape']);
});

test('Back closes a PDF opened from a sheet and leaves the sheet open', () => {
  const button = element();
  const sheet = element({ role: 'dialog' });
  const viewer = element({ role: 'dialog', holds: [button] });
  page([sheet, viewer], button);
  assert.equal(closeOverlay(), true);
  assert.deepEqual([viewer.keys, sheet.keys], [['Escape'], []]);
});

test('Back closes a PDF that has just opened, not the sheet that still has focus', () => {
  const button = element();
  const sheet = element({ role: 'dialog', holds: [button] });
  const viewer = element({ role: 'dialog' });
  page([sheet, viewer], button);
  assert.equal(closeOverlay(), true);
  assert.deepEqual([viewer.keys, sheet.keys, button.keys], [['Escape'], [], []]);
});

test('Back closes a sheet that has just opened, before focus is inside it', () => {
  const body = element();
  const sheet = element({ role: 'dialog' });
  page([sheet], body, body);
  assert.equal(closeOverlay(), true);
  assert.deepEqual([sheet.keys, body.keys], [['Escape'], []]);
});
