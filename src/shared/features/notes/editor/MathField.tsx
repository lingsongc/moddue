// The equation being edited: a MathLive field in the equation's own place. It writes each change to the note, and leaves
// by the arrows, Tab, Enter or Escape.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { whenReachable } from './focusText';
import { mathLive } from './loadMathLive';
import type { MathSession } from './noteEditing';
import { scrollClear } from './scrollClear';

export function MathField({ latex, session }: { latex: string; session: MathSession }) {
  const host = useRef<HTMLSpanElement>(null);
  // What the field last put in the note, so a different value there came from somewhere else.
  const written = useRef(latex);

  useLayoutEffect(() => {
    const field = new (mathLive().MathfieldElement)();
    field.setAttribute('aria-label', 'Equation');
    host.current!.append(field);
    field.mathVirtualKeyboardPolicy = 'manual';
    field.menuItems = [];
    field.popoverPolicy = 'off';
    // MathLive's field asks for no device keyboard, which on Android leaves nothing to type with.
    field.shadowRoot?.querySelector('[part=keyboard-sink]')?.setAttribute('inputmode', 'text');
    // An equation in the text is set as compactly here as it is drawn.
    field.defaultMode = session.block ? 'math' : 'inline-math';
    const source = written.current;
    field.value = source;
    // MathLive rewrites what it reads, so an equation left as it was keeps its own source.
    const opened = field.getValue('latex-expanded');
    const sync = () => {
      const value = field.getValue('latex-expanded');
      const next = value === opened ? source : value;
      if (next === written.current) return;
      written.current = next;
      session.write(next);
    };
    const keyDown = (event: KeyboardEvent) => {
      // While a command name is being typed, these keys finish or cancel it.
      if (event.isComposing || field.mode === 'latex') return;
      if (event.key === 'Enter' || event.key === 'Escape') session.leave('after');
      else if (event.key === 'Backspace' && !field.value) session.leave('remove');
      else if (event.key === 'Tab' && !field.value.includes('\\placeholder')) {
        if (event.shiftKey) session.leave('before');
        else document.querySelector<HTMLElement>('[data-math-toolbar] [role="tab"][aria-selected="true"]')?.focus();
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const moveOut = (event: Event) => {
      event.preventDefault();
      const { direction } = (event as CustomEvent<{ direction: string }>).detail;
      session.leave(direction === 'backward' || direction === 'upward' ? 'before' : 'after');
    };
    const blur = () => session.checkFocus();
    // The math toolbar is taller than the one it replaces, the keyboard lifts it, and the equation can grow behind it.
    const keepClear = () => scrollClear(field);
    const growth = new ResizeObserver(keepClear);
    growth.observe(field);
    window.visualViewport?.addEventListener('resize', keepClear);
    field.addEventListener('input', sync);
    field.addEventListener('keydown', keyDown, true);
    field.addEventListener('move-out', moveOut);
    field.addEventListener('focusout', blur);
    session.attach({
      element: field,
      focus: () => field.focus(),
      insert: (template, takeFocus) => {
        field.insert(template, { selectionMode: 'placeholder', focus: takeFocus });
        sync();
      },
    });
    const focus = () => {
      field.focus();
      field.position = session.caret ?? field.lastOffset;
    };
    // At once for one already written, so no key falls between choosing it and typing. A new one comes from the Insert
    // menu, which would take focus back.
    if (source) focus();
    const cancel = whenReachable(field, focus);
    return () => {
      cancel();
      growth.disconnect();
      window.visualViewport?.removeEventListener('resize', keepClear);
      field.removeEventListener('focusout', blur);
      session.caret = field.position;
      field.remove();
      session.detach();
    };
  }, [session]);

  useEffect(() => { if (latex !== written.current) session.changedElsewhere(); }, [latex, session]);

  return <span ref={host} data-math-field />;
}
