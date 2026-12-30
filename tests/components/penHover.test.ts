import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { endHoverWhenPenLeaves, watchPenHover } from '../../src/shared/shell/penHover';

function hover(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const element = new EventTarget(), seen: string[] = [];
  const stop = watchPenHover(element, { onMove: () => seen.push('move'), onGone: () => seen.push('gone') });
  const send = (type: string, pointerType = 'pen', buttons = 0) => element.dispatchEvent(Object.assign(new Event(type), { pointerType, buttons }));
  return { seen, send, stop, wait: (ms: number) => t.mock.timers.tick(ms) };
}

test('a pen taken away without a word is gone once its moves stop, and only once', t => {
  const { seen, send, wait } = hover(t);
  for (let i = 0; i < 20; i++) { send('pointermove'); wait(50); }
  assert.deepEqual(seen, Array(20).fill('move'));
  wait(1000);
  send('pointerleave');
  assert.deepEqual(seen.slice(20), ['gone']);
});

test('pressing the pen down or leaving the pages ends the hover at once', t => {
  const { seen, send } = hover(t);
  send('pointermove'); send('pointerdown'); send('pointermove', 'pen', 1);
  send('pointermove'); send('pointerleave');
  assert.deepEqual(seen, ['move', 'gone', 'move', 'gone']);
});

test('a finger or a mouse is not a hovering pen', t => {
  const { seen, send, wait } = hover(t);
  send('pointermove', 'touch'); send('pointermove', 'mouse'); wait(1000);
  assert.deepEqual(seen, []);
});

test('closing the PDF while the pen hovers ends the hover', t => {
  const { seen, send, stop, wait } = hover(t);
  send('pointermove'); stop(); send('pointermove'); wait(1000);
  assert.deepEqual(seen, ['move', 'gone']);
});

test('on Android, a button stops looking hovered once the pen is taken away, also straight after pressing it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.getter(navigator, 'userAgent', () => 'Mozilla/5.0 (Linux; Android 16)');
  const before = globalThis.PointerEvent;
  globalThis.PointerEvent = class extends Event {} as unknown as typeof PointerEvent;
  t.after(() => { globalThis.PointerEvent = before; });
  let ended = 0;
  const page = Object.assign(new EventTarget(), { documentElement: new EventTarget() });
  page.documentElement.addEventListener('pointerover', () => { ended += 1; });
  endHoverWhenPenLeaves(page as unknown as Document);
  const send = (type: string, pointerType = 'pen', buttons = 0) => page.dispatchEvent(Object.assign(new Event(type), { pointerType, buttons }));
  for (let i = 0; i < 20; i++) { send('pointermove'); t.mock.timers.tick(50); }
  assert.equal(ended, 0);
  t.mock.timers.tick(1000);
  assert.equal(ended, 1);
  send('pointermove'); send('pointerdown', 'pen', 1); t.mock.timers.tick(1000);
  assert.equal(ended, 1);
  send('pointerup'); t.mock.timers.tick(1000);
  assert.equal(ended, 2);
  send('pointermove', 'mouse'); send('pointerup', 'touch'); t.mock.timers.tick(1000);
  assert.equal(ended, 2);
});
