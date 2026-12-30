// Refreshes file lists and link counts when the files in a note's text change, whether typed here, in another tab or
// received. Ordinary typing refreshes nothing.
import { notifyChange } from '../../../data/changeNotifications';
import { appDatabaseName } from '../../../data/appDatabase';
import { readUpdate } from '../../../sync/notes/noteText';
import { noteTextStore, onNoteTextChange } from './noteStore';

const settleDelay = 500;

export function watchNoteFiles({ store = noteTextStore, onTextChange = onNoteTextChange,
  refresh = () => notifyChange(appDatabaseName, 'attachments'), delay = settleDelay }: {
  store?: Pick<typeof noteTextStore, 'load'>; onTextChange?: typeof onNoteTextChange; refresh?(): void; delay?: number } = {}): () => void {
  const known = new Map<string, string>();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  const check = async (noteId: string) => {
    waiting.delete(noteId);
    const files = readUpdate((await store.load(noteId)).update).fileIds.sort().join();
    // What a note held before its first change here isn't known, so that one always refreshes.
    if (known.get(noteId) === files) return;
    known.set(noteId, files);
    refresh();
  };
  const unsubscribe = onTextChange(noteId => {
    clearTimeout(waiting.get(noteId));
    waiting.set(noteId, setTimeout(() => { check(noteId).catch(() => {}); }, delay));
  });
  return () => {
    unsubscribe();
    waiting.forEach(clearTimeout);
  };
}
