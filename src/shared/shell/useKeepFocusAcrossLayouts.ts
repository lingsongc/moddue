// Keeps keyboard focus in a shell when a layout change removes the focused control: focus moves to the control with the
// same accessible name in the new layout, or to a fallback.
import { useCallback, useEffect, useRef } from 'react';

export function useKeepFocusAcrossLayouts(layout: string, fallback: () => HTMLElement | null | undefined): (element: HTMLElement | null) => void {
  const shell = useRef<HTMLElement | null>(null);
  const lastName = useRef<string | null>(null);
  const lastLayout = useRef(layout);

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      lastName.current = target && shell.current?.contains(target) ? accessibleName(target) : null;
    };
    const forget = (event: FocusEvent) => {
      const target = event.target;
      queueMicrotask(() => {
        if (target instanceof Node && target.isConnected && document.activeElement === document.body) lastName.current = null;
      });
    };
    document.addEventListener('focusin', remember);
    document.addEventListener('focusout', forget);
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('focusout', forget);
    };
  }, []);

  useEffect(() => {
    if (lastLayout.current === layout) return;
    lastLayout.current = layout;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    const name = lastName.current;
    if (name === null) return;
    const match = [...shell.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? []].find(element => accessibleName(element) === name);
    (match ?? fallback())?.focus();
  }, [layout, fallback]);

  return useCallback((element: HTMLElement | null) => { shell.current = element; }, []);
}

function accessibleName(element: HTMLElement): string {
  return element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
}
