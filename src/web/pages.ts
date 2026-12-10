// Web view pages: each is a sidebar destination except Edit Handbook, opened from Handbooks, a module's page, opened from
// Modules, the Manual timetable editor, opened from Timetable and the setup prompts, Account, opened from the sidebar's
// account button, and Handbook setup, which opens full screen outside the shell. Form pages keep a centred column, wider for
// the Manual timetable editor. A page with its own heading has no shell header.
import type { ComponentType } from 'react';
import { Book, Calendar, CalendarClock, GridSquares, Home, LibraryBig, Notebook, User, type IconProps } from '@keyline-icons/react';
import { Book as BookFill, Calendar as CalendarFill, CalendarClock as CalendarClockFill, GridSquares as GridSquaresFill, Home as HomeFill, LibraryBig as LibraryBigFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';

export type PageId = 'home' | 'calendar' | 'notes' | 'handbooks' | 'handbook-edit' | 'handbook-setup' | 'timetable' | 'manual-timetable' | 'modules' | 'module' | 'components' | 'account';

type PageIcon = ComponentType<IconProps>;

// filledIcon is shown while the page is current; a page without one keeps its outline icon.
export const pages: { id: PageId; title: string; icon: PageIcon; filledIcon?: PageIcon; width?: 'form' | 'wide-form'; fullScreen?: boolean; inSidebar?: boolean; ownHeading?: boolean }[] = [
  { id: 'home', title: 'Home', icon: Home, filledIcon: HomeFill },
  { id: 'calendar', title: 'Calendar', icon: Calendar, filledIcon: CalendarFill },
  { id: 'notes', title: 'Notes', icon: Notebook, filledIcon: NotebookFill },
  { id: 'handbooks', title: 'Handbooks', icon: Book, filledIcon: BookFill },
  { id: 'handbook-edit', title: 'Edit Handbook', icon: Book, filledIcon: BookFill, width: 'form', inSidebar: false },
  { id: 'handbook-setup', title: 'New Handbook', icon: Book, filledIcon: BookFill, fullScreen: true, inSidebar: false },
  { id: 'timetable', title: 'Timetable', icon: CalendarClock, filledIcon: CalendarClockFill },
  { id: 'manual-timetable', title: 'Manual timetable', icon: CalendarClock, filledIcon: CalendarClockFill, width: 'wide-form', inSidebar: false },
  { id: 'modules', title: 'Modules', icon: LibraryBig, filledIcon: LibraryBigFill },
  { id: 'module', title: 'Module', icon: LibraryBig, filledIcon: LibraryBigFill, width: 'form', inSidebar: false, ownHeading: true },
  { id: 'components', title: 'Components', icon: GridSquares, filledIcon: GridSquaresFill },
  { id: 'account', title: 'Account', icon: User, inSidebar: false },
];
