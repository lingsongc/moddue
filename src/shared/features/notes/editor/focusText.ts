// Puts the cursor back in a note's text after a menu or dialog. The page takes no focus until those have closed, and they
// then return it to the button that opened them, so the text waits for both.
import type { Editor } from '@tiptap/core';

const longestWait = 2_000;

export function focusText(editor: Editor): void {
  const started = performance.now();
  const wait = () => {
    if (editor.isDestroyed) return;
    if (editor.view.dom.closest('[inert], [aria-hidden="true"]') && performance.now() - started < longestWait) requestAnimationFrame(wait);
    else requestAnimationFrame(() => requestAnimationFrame(() => { if (!editor.isDestroyed) editor.view.focus(); }));
  };
  requestAnimationFrame(wait);
}
