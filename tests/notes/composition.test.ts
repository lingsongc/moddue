import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EditorView } from '@tiptap/pm/view';
import { keepCompositionOpen } from '../../src/shared/features/notes/editor/composition';

test('a pause while composing a word does not end it, and ending it still finishes', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ended: string[] = [];
  const dom = new EventTarget(), input = { composingTimeout: undefined as unknown };
  // The editor's own timers: a long one while composing and a short one once the word is chosen.
  const schedule = (reason: string, delay: number) => () => {
    clearTimeout(input.composingTimeout as NodeJS.Timeout);
    input.composingTimeout = setTimeout(() => ended.push(reason), delay);
  };
  for (const type of ['compositionstart', 'compositionupdate']) dom.addEventListener(type, schedule('pause', 5000));
  dom.addEventListener('compositionend', schedule('chosen', 20));
  keepCompositionOpen({ dom, input } as unknown as EditorView);

  dom.dispatchEvent(new Event('compositionstart'));
  dom.dispatchEvent(new Event('compositionupdate'));
  t.mock.timers.tick(60_000);
  assert.deepEqual(ended, []);
  dom.dispatchEvent(new Event('compositionend'));
  t.mock.timers.tick(20);
  assert.deepEqual(ended, ['chosen']);
});
