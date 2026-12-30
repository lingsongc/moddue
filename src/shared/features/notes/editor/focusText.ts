// Puts focus into a note after a menu or dialog. The page takes no focus until those have closed, and they then return it
// to the button that opened them, so this waits for both.
import type { Editor } from '@tiptap/core';

const longestWait = 2_000;

/** Runs once the element can keep focus; the returned function cancels. */
export function whenReachable(element: Element, run: () => void): () => void {
  const started = performance.now();
  let frame = 0;
  const wait = () => {
    if (element.closest('[inert], [aria-hidden="true"]') && performance.now() - started < longestWait) frame = requestAnimationFrame(wait);
    else frame = requestAnimationFrame(() => { frame = requestAnimationFrame(run); });
  };
  frame = requestAnimationFrame(wait);
  return () => cancelAnimationFrame(frame);
}

export function focusText(editor: Editor): void {
  if (editor.isDestroyed) return;
  whenReachable(editor.view.dom, () => { if (!editor.isDestroyed) editor.view.focus(); });
}
