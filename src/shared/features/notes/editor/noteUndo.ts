// One undo history for an open note, kept while the note is switched between the editor and Markdown.
import { defaultDeleteFilter, defaultProtectedNodes, ySyncPluginKey } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { noteFragment } from '../../../sync/notes/noteText';

/** Marks edits made as Markdown, so they can be undone like the editor's own. */
export const markdownEdit = 'markdown';

const histories = new WeakMap<Y.Doc, Y.UndoManager>();

export function undoHistory(doc: Y.Doc): Y.UndoManager {
  const kept = histories.get(doc);
  if (kept) return kept;
  const history = new Y.UndoManager(doc.getXmlFragment(noteFragment), {
    trackedOrigins: new Set([ySyncPluginKey, markdownEdit]),
    deleteFilter: item => defaultDeleteFilter(item, defaultProtectedNodes),
    captureTransaction: transaction => transaction.meta.get('addToHistory') !== false,
  });
  // Each editor's undo plugin stops the history when that editor goes, even while the next one or Markdown is using it.
  // Destroying the document ends it instead.
  history.destroy = () => {};
  histories.set(doc, history);
  return history;
}
