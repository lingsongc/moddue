// Web view pages: sidebar destinations, pages opened from them (inSidebar: false) and full-screen Handbook setup. Form pages
// keep a centred column.
import type { ComponentType } from 'react';
import { Book, Calendar, CalendarClock, CircleCheck, GridSquares, Home, LibraryBig, Notebook, User, type IconProps } from '@keyline-icons/react';
import { Book as BookFill, Calendar as CalendarFill, CalendarClock as CalendarClockFill, CircleCheck as CircleCheckFill, GridSquares as GridSquaresFill, Home as HomeFill, LibraryBig as LibraryBigFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';
import { pathFor } from '../shared/shell/navigation';

export type PageId = 'home' | 'tasks' | 'calendar' | 'notes' | 'notes-folder' | 'handbooks' | 'handbook-edit' | 'handbook-setup' | 'timetable' | 'timetable-setup' | 'manual-timetable' | 'modules' | 'module' | 'general' | 'components' | 'account';

type PageIcon = ComponentType<IconProps>;
type WebTarget = { moduleId?: string; handbookId?: string };
export type WebRoute = { page: PageId; notesModuleId?: string } & WebTarget;

// filledIcon is shown while the page is current; a page without one keeps its outline icon.
export const pages: { id: PageId; title: string; icon: PageIcon; filledIcon?: PageIcon; width?: 'form' | 'wide-form'; fullScreen?: boolean; inSidebar?: boolean; ownHeading?: boolean }[] = [
  { id: 'home', title: 'Home', icon: Home, filledIcon: HomeFill },
  { id: 'calendar', title: 'Calendar', icon: Calendar, filledIcon: CalendarFill },
  { id: 'notes', title: 'Notes', icon: Notebook, filledIcon: NotebookFill },
  { id: 'notes-folder', title: 'Notes', icon: Notebook, filledIcon: NotebookFill, width: 'form', inSidebar: false, ownHeading: true },
  { id: 'handbooks', title: 'Handbooks', icon: Book, filledIcon: BookFill },
  { id: 'handbook-edit', title: 'Edit Handbook', icon: Book, filledIcon: BookFill, width: 'form', inSidebar: false },
  { id: 'handbook-setup', title: 'New Handbook', icon: Book, filledIcon: BookFill, fullScreen: true, inSidebar: false },
  { id: 'timetable', title: 'Timetable', icon: CalendarClock, filledIcon: CalendarClockFill },
  { id: 'timetable-setup', title: 'Set up timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form', inSidebar: false },
  { id: 'manual-timetable', title: 'Manual timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form', inSidebar: false },
  { id: 'tasks', title: 'Tasks', icon: CircleCheck, filledIcon: CircleCheckFill, width: 'wide-form' },
  { id: 'modules', title: 'Modules', icon: LibraryBig, filledIcon: LibraryBigFill },
  { id: 'module', title: 'Module', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', inSidebar: false, ownHeading: true },
  { id: 'general', title: 'General', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', inSidebar: false, ownHeading: true },
  { id: 'components', title: 'Components', icon: GridSquares, filledIcon: GridSquaresFill },
  { id: 'account', title: 'Account', icon: User, inSidebar: false },
];

export function notesFolderPath(moduleId?: string | null): string {
  return `/notes/${moduleId == null ? 'general' : encodeURIComponent(moduleId)}`;
}

export function webPathFor(page: PageId, target: WebTarget = {}): string {
  if (page === 'general') return '/modules/general';
  if (page === 'module') return target.moduleId ? `/modules/${encodeURIComponent(target.moduleId)}` : '/modules';
  if (page === 'handbook-edit') return target.handbookId ? `/handbooks/${encodeURIComponent(target.handbookId)}/edit` : '/handbooks';
  if (page === 'manual-timetable' && target.moduleId) return `/manual-timetable/${encodeURIComponent(target.moduleId)}`;
  if (page === 'notes-folder') return notesFolderPath(target.moduleId);
  return pathFor(page);
}

export function readWebRoute(pathname: string): WebRoute | null {
  const detail = /^\/(notes|modules|manual-timetable)\/([^/]+)$/.exec(pathname);
  if (detail) {
    const moduleId = decodeId(detail[2]);
    if (!moduleId) return null;
    if (detail[1] === 'notes') return moduleId === 'general' ? { page: 'notes-folder' } : { page: 'notes-folder', notesModuleId: moduleId };
    if (detail[1] === 'modules') return moduleId === 'general' ? { page: 'general' } : { page: 'module', moduleId };
    return { page: 'manual-timetable', moduleId };
  }
  const handbook = /^\/handbooks\/([^/]+)\/edit$/.exec(pathname);
  if (handbook) {
    const handbookId = decodeId(handbook[1]);
    return handbookId ? { page: 'handbook-edit', handbookId } : null;
  }
  const page = pages.find(({ id }) => !['notes-folder', 'module', 'general', 'handbook-edit'].includes(id) && pathname === pathFor(id));
  return page ? { page: page.id } : null;
}

function decodeId(segment: string): string | null {
  try {
    const id = decodeURIComponent(segment);
    return id.trim() ? id : null;
  } catch { return null; }
}
