// Marks a note's editor while its text is being edited, which the app's layout hides its bottom navigation for. Only focus in the
// text or an equation starts it: a press on the toolbar must not move the toolbar from under the pointer.
import { useEffect, type RefObject } from 'react';

/** Whether the text is still being edited now that `focused` has focus. */
export function isStillEditing(was: boolean, editor: Element, focused: Element | null): boolean {
  if (focused && editor.contains(focused) && focused.matches('[contenteditable="true"], math-field')) return true;
  // Its toolbar and menus, which open outside the editor, leave things as they are.
  return was && ((focused !== null && editor.contains(focused)) || editor.querySelector('[aria-expanded="true"]') !== null);
}

export function useEditingMark(editor: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => editor.current !== null && isStillEditing(editor.current.hasAttribute('data-editing'), editor.current, document.activeElement);
    const mark = (isEditing: boolean) => editor.current?.toggleAttribute('data-editing', isEditing);
    const follow = () => {
      clearTimeout(timer);
      // A closing menu drops focus for a moment before giving it back, so the mark is only cleared after a wait.
      if (next()) mark(true);
      else timer = setTimeout(() => mark(next()), 100);
    };
    document.addEventListener('focusin', follow);
    document.addEventListener('focusout', follow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', follow);
      document.removeEventListener('focusout', follow);
    };
  }, [editor]);
}
