// The PDF viewer's place in history: it opens at its own address above the current page, which stays as it was, so a draft
// or a place in a note is still there when it closes.
import { useState } from 'react';
import { filePath, go, pathFor, readFileRoute, requestedModuleId } from './navigation';

/** Opens a PDF above the current page. The entry keeps the page's own state, because the page below still reads it. */
export function viewFile(id: string): void {
  go(filePath(id), false, { ...history.state, openedInApp: true });
}

/** Follows the address as the viewer opens and closes. */
export function createFileView() {
  let viewed = readFileRoute(location.pathname);
  let below = viewed === null ? pageKey() : null;
  let closing = false;
  let mustStay = () => false;
  /** Going forward again after a refused Back takes a moment, so a close asked for meanwhile waits for it. */
  let returning: 'no' | 'staying' | 'closing' = 'no';
  const leave = () => {
    closing = true;
    if (history.state?.openedInApp) history.back();
    else go(pathFor('notes'), true);
  };
  return {
    /** Asked when Back leaves the viewer; true keeps it open, for a question only the person can answer. */
    guard(check: () => boolean): void { mustStay = check; },
    /** Called on every address change. pageStays: only the viewer opened or closed, so the page must not react. */
    changed(): { fileId: string | null; pageStays: boolean } {
      const wasViewing = viewed !== null;
      const next = readFileRoute(location.pathname);
      if (viewed !== null && next === null && !closing && mustStay()) {
        // Back already happened, so the viewer's own address is put back.
        returning = 'staying';
        history.forward();
        return { fileId: viewed, pageStays: true };
      }
      const closeNow = returning === 'closing' && next !== null;
      returning = 'no';
      closing = false;
      viewed = next;
      if (closeNow) leave();
      if (viewed !== null) return { fileId: viewed, pageStays: true };
      const key = pageKey();
      const pageStays = wasViewing && key === below;
      below = key;
      return { fileId: null, pageStays };
    },
    /** Goes back to the page below, or to Notes when the viewer was opened from its address. */
    close(): void {
      // Going back takes a moment, and a second Back or Escape in it would leave the page below too.
      if (closing || viewed === null) return;
      if (returning === 'no') leave();
      else returning = 'closing';
    },
  };
}

/** The file being viewed. changed() returns whether the page must ignore this address change. */
export function useFileView(): { fileId: string | null; close(): void; guard(check: () => boolean): void; changed(): boolean } {
  const [view] = useState(createFileView);
  const [fileId, setFileId] = useState(() => readFileRoute(location.pathname));
  const [changed] = useState(() => () => {
    const change = view.changed();
    setFileId(change.fileId);
    return change.pageStays;
  });
  return { fileId, close: view.close, guard: view.guard, changed };
}

// The app view's module pages share one address and keep the module in the entry.
const pageKey = () => JSON.stringify([location.pathname, requestedModuleId()]);
