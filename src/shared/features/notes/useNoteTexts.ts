// The text of every note, ready to compare while a search is typed. It is read when a search starts, and again after notes
// change or text is saved or received. Reading only starts then, because most visits to Notes never search.
import { useEffect, useState } from 'react';
import { noteRepository, onNoteTextChange } from './data-access/noteStore';
import { searchText, type SearchText } from './noteSearch';

export type NoteTexts = { status: 'loading' | 'failed' | 'loaded'; texts: ReadonlyMap<string, SearchText> };

const none: NoteTexts = { status: 'loading', texts: new Map() };
const settleDelay = 500;

/** library is what the page shows; a new one means saved records changed. */
export function useNoteTexts(isSearching: boolean, library: unknown): NoteTexts {
  const [found, setFound] = useState(none);
  useEffect(() => {
    if (!isSearching) return;
    let isCurrent = true;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      noteRepository.texts().then(texts => {
        if (isCurrent) setFound({ status: 'loaded', texts: new Map([...texts].map(([id, text]) => [id, searchText(text)])) });
      }).catch(() => { if (isCurrent) setFound(current => ({ ...current, status: 'failed' })); });
    };
    load();
    const unsubscribe = onNoteTextChange(() => {
      clearTimeout(waiting);
      waiting = setTimeout(load, settleDelay);
    });
    return () => {
      isCurrent = false;
      clearTimeout(waiting);
      unsubscribe();
    };
  }, [isSearching, library]);
  return found;
}
