// Where the user was in Notes, kept while the app is open, so Notes in the navigation goes back to it. Only the note left
// last keeps its scroll, cursor and Markdown mode; opening a list or another note starts that note from the top again.
import { pathFor } from './navigation';

/** cursor holds the selection in whatever form the editor can find again; null when the text wasn't being edited. */
export type NotePlace = { noteId: string; isMarkdown: boolean; scroll: number; cursor: unknown };

let lastPath: string | null = null;
let place: NotePlace | null = null;

const isInNotes = (path: string) => path === pathFor('notes') || path.startsWith(`${pathFor('notes')}/`);

/** Called with each address shown. */
export function rememberNotesPath(path: string): void {
  if (!isInNotes(path)) return;
  if (path !== lastPath) place = null;
  lastPath = path;
}

/** Where Notes in the navigation leads: back to where the user was, or to the overview when already in Notes. */
export function notesDestination(from: string): string {
  return isInNotes(from) || lastPath === null ? pathFor('notes') : lastPath;
}

export function keepNotePlace(change: Pick<NotePlace, 'noteId'> & Partial<NotePlace>): void {
  const kept = place?.noteId === change.noteId ? place : { isMarkdown: false, scroll: 0, cursor: null };
  place = { ...kept, ...change };
}

export const notePlace = (noteId: string): NotePlace | null => place?.noteId === noteId ? place : null;
