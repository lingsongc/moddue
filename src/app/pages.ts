// App view pages: navigation destinations, pages opened from them and full-screen Handbook setup. Form pages keep a readable
// column in wide windows.
import type { ComponentType } from 'react';
import { Book, Calendar, CalendarClock, CircleCheck, GridSquares, Home, LibraryBig, Notebook, type IconProps } from '@keyline-icons/react';
import { Book as BookFill, Calendar as CalendarFill, CalendarClock as CalendarClockFill, GridSquares as GridSquaresFill, Home as HomeFill, LibraryBig as LibraryBigFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';

export type PageId = 'home' | 'tasks' | 'calendar' | 'notes' | 'notes-folder' | 'note' | 'more' | 'handbooks' | 'handbook-edit' | 'handbook-setup' | 'timetable' | 'timetable-setup' | 'manual-timetable' | 'modules' | 'module' | 'general';

type PageIcon = ComponentType<IconProps>;

// filledIcon is shown while the page is current.
export const pages: { id: PageId; title: string; shortTitle?: string; icon: PageIcon; filledIcon: PageIcon; inNavigation?: boolean; width?: 'form' | 'wide-form' | 'note'; fullScreen?: boolean; ownHeading?: boolean }[] = [
  { id: 'home', title: 'Home', icon: Home, filledIcon: HomeFill, inNavigation: true },
  { id: 'calendar', title: 'Calendar', icon: Calendar, filledIcon: CalendarFill, inNavigation: true },
  { id: 'notes', title: 'Notes', icon: Notebook, filledIcon: NotebookFill, inNavigation: true },
  { id: 'notes-folder', title: 'Notes', icon: Notebook, filledIcon: NotebookFill, ownHeading: true },
  { id: 'note', title: 'Note', icon: Notebook, filledIcon: NotebookFill, width: 'note', ownHeading: true },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: GridSquares, filledIcon: GridSquaresFill, inNavigation: true },
  { id: 'tasks', title: 'Tasks', icon: CircleCheck, filledIcon: CircleCheck },
  { id: 'handbooks', title: 'Handbooks', icon: Book, filledIcon: BookFill },
  { id: 'handbook-edit', title: 'Edit Handbook', icon: Book, filledIcon: BookFill, width: 'form' },
  { id: 'handbook-setup', title: 'New Handbook', icon: Book, filledIcon: BookFill, fullScreen: true },
  { id: 'timetable', title: 'Timetable', icon: CalendarClock, filledIcon: CalendarClockFill },
  { id: 'timetable-setup', title: 'Set up timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form' },
  { id: 'manual-timetable', title: 'Manual timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form' },
  { id: 'modules', title: 'Modules', icon: LibraryBig, filledIcon: LibraryBigFill },
  { id: 'module', title: 'Module', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', ownHeading: true },
  { id: 'general', title: 'General', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', ownHeading: true },
];
