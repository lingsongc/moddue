// App view pages: the navigation destinations, pages opened from More, a module's page opened from Modules, and Handbook
// setup opened full screen. Form pages keep a readable column in wide windows. A page with its own heading has none in the
// header.
import type { ComponentType } from 'react';
import { Book, Calendar, CalendarClock, GridSquares, Home, LibraryBig, Notebook, type IconProps } from '@keyline-icons/react';
import { Book as BookFill, Calendar as CalendarFill, CalendarClock as CalendarClockFill, GridSquares as GridSquaresFill, Home as HomeFill, LibraryBig as LibraryBigFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';

export type PageId = 'home' | 'calendar' | 'notes' | 'more' | 'handbooks' | 'handbook-edit' | 'handbook-setup' | 'timetable' | 'manual-timetable' | 'modules' | 'module';

type PageIcon = ComponentType<IconProps>;

// filledIcon is shown while the page is current.
export const pages: { id: PageId; title: string; shortTitle?: string; icon: PageIcon; filledIcon: PageIcon; inNavigation?: boolean; width?: 'form' | 'wide-form'; fullScreen?: boolean; ownHeading?: boolean }[] = [
  { id: 'home', title: 'Home', icon: Home, filledIcon: HomeFill, inNavigation: true },
  { id: 'calendar', title: 'Calendar', icon: Calendar, filledIcon: CalendarFill, inNavigation: true },
  { id: 'notes', title: 'Notes', icon: Notebook, filledIcon: NotebookFill, inNavigation: true },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: GridSquares, filledIcon: GridSquaresFill, inNavigation: true },
  { id: 'handbooks', title: 'Handbooks', icon: Book, filledIcon: BookFill },
  { id: 'handbook-edit', title: 'Edit Handbook', icon: Book, filledIcon: BookFill, width: 'form' },
  { id: 'handbook-setup', title: 'New Handbook', icon: Book, filledIcon: BookFill, fullScreen: true },
  { id: 'timetable', title: 'Timetable', icon: CalendarClock, filledIcon: CalendarClockFill },
  { id: 'manual-timetable', title: 'Manual timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form' },
  { id: 'modules', title: 'Modules', icon: LibraryBig, filledIcon: LibraryBigFill },
  { id: 'module', title: 'Module', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', ownHeading: true },
];
