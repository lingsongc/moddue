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
  return {
    /** Called on every address change. pageStays: only the viewer opened or closed, so the page must not react. */
    changed(): { fileId: string | null; pageStays: boolean } {
      const wasViewing = viewed !== null;
      closing = false;
      viewed = readFileRoute(location.pathname);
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
      if (history.state?.openedInApp) {
        closing = true;
        history.back();
      } else go(pathFor('notes'), true);
    },
  };
}

/** The file being viewed. changed() returns whether the page must ignore this address change. */
export function useFileView(): { fileId: string | null; close(): void; changed(): boolean } {
  const [view] = useState(createFileView);
  const [fileId, setFileId] = useState(() => readFileRoute(location.pathname));
  const [changed] = useState(() => () => {
    const change = view.changed();
    setFileId(change.fileId);
    return change.pageStays;
  });
  return { fileId, close: view.close, changed };
}

// The app view's module pages share one address and keep the module in the entry.
const pageKey = () => JSON.stringify([location.pathname, requestedModuleId()]);
