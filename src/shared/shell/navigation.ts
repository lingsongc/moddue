// Path-based navigation shared by the web and app shells.
import { parseDate, type CalendarDate } from '@internationalized/date';

export function pathFor(page: string): string {
  return page === 'home' ? '/' : `/${page}`;
}

/** A page under /notes: a module's or General's folder, a folder inside one, or a note. */
export type NotesRoute = { page: 'notes-folder'; notesModuleId?: string; notesFolderId?: string } | { page: 'note'; noteId: string };

export function notesFolderPath(moduleId?: string | null): string {
  return `/notes/${moduleId == null ? 'general' : encodeURIComponent(moduleId)}`;
}

export const folderPath = (id: string) => `/notes/folders/${encodeURIComponent(id)}`;
export const notePath = (id: string) => `/notes/note/${encodeURIComponent(id)}`;

/** The page listing what is in a place. General's own items are listed in the Notes overview. */
export function placePath({ moduleId, folderId }: { moduleId: string | null; folderId?: string | null }): string {
  if (folderId) return folderPath(folderId);
  return moduleId === null ? pathFor('notes') : notesFolderPath(moduleId);
}

export function readNotesRoute(pathname: string): NotesRoute | null {
  const [, kind, segment] = /^\/notes\/(?:(folders|note)\/)?([^/]+)$/.exec(pathname) ?? [];
  const id = segment === undefined ? null : decodeId(segment);
  if (!id) return null;
  if (kind === 'folders') return { page: 'notes-folder', notesFolderId: id };
  if (kind === 'note') return { page: 'note', noteId: id };
  return id === 'general' ? { page: 'notes-folder' } : { page: 'notes-folder', notesModuleId: id };
}

export const filePath = (id: string) => `/files/${encodeURIComponent(id)}`;

/** The file whose viewer an address opens. */
export function readFileRoute(pathname: string): string | null {
  const segment = /^\/files\/([^/]+)$/.exec(pathname)?.[1];
  return segment === undefined ? null : decodeId(segment);
}

/** An ID from an address, or null when it is blank or malformed. */
export function decodeId(segment: string): string | null {
  try {
    const id = decodeURIComponent(segment);
    return id.trim() ? id : null;
  } catch { return null; }
}

// The browser fires popstate only for Back and Forward, so in-app moves announce themselves the same way.
// Moving to the current address does nothing, as hash links did.
export function go(path: string, replace = false, state: unknown = null) {
  if (location.pathname === path) return;
  if (replace) history.replaceState(state, '', path);
  else history.pushState(state, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}

// The module to show, asked for by Modules when opening a module's page, by the Timetable page and a module's page when
// opening the Manual timetable editor, or by a module's page when opening Add task, and the Handbook the Handbooks page asked Edit
// Handbook to edit, read from the history entry.
export function requestedModuleId(): string | undefined {
  const moduleId: unknown = history.state?.moduleId;
  return typeof moduleId === 'string' ? moduleId : undefined;
}

/** Whether a note was opened by creating it, so its title takes focus. */
export const openedNewNote = () => history.state?.newNote === true;

/** What was searched for when this note was opened from a search's results; null when it wasn't. */
export const searchOpenedFrom = (): string | null => typeof history.state?.fromSearch === 'string' ? history.state.fromSearch : null;

/** Keeps a value in this history entry, so Back and Forward find it again. */
export function keepInEntry(name: string, value: unknown): void {
  history.replaceState({ ...history.state, [name]: value }, '');
}

/** Read as unknown, because an entry can outlive the version of the app that wrote it. */
export const keptInEntry = (name: string): unknown => globalThis.history?.state?.[name];

export function requestedHandbookId(): string | null {
  const handbookId: unknown = history.state?.handbookId;
  return typeof handbookId === 'string' ? handbookId : null;
}

// The date the calendar asked Add task to fill in.
export function requestedEntryDate(): CalendarDate | undefined {
  const date: unknown = history.state?.date;
  if (typeof date !== 'string') return undefined;
  try { return parseDate(date); } catch { return undefined; }
}

// Edit Handbook was opened from Handbooks, so leaving steps back there; one opened without a Handbook goes to Handbooks.
export function leaveHandbookEdit() {
  if (requestedHandbookId()) history.back();
  else go(pathFor('handbooks'), true);
}
