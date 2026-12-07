// Web view pages: each is a sidebar destination, and Handbook setup opens full screen outside the shell. Form pages keep a
// centred column, wider for the Manual timetable editor.
import type { ComponentType } from 'react';
import { Calendar, GridSquares, Home, Notebook, User, type IconProps } from '@keyline-icons/react';
import { Calendar as CalendarFill, GridSquares as GridSquaresFill, Home as HomeFill, Notebook as NotebookFill } from '@keyline-icons/react/fill';

export type PageId = 'home' | 'calendar' | 'notes' | 'handbook-setup' | 'timetable' | 'manual-timetable' | 'components' | 'account';

type PageIcon = ComponentType<IconProps>;

// filledIcon is shown while the page is current; a page without one keeps its outline icon.
export const pages: { id: PageId; title: string; icon: PageIcon; filledIcon?: PageIcon; width?: 'form' | 'wide-form'; fullScreen?: boolean }[] = [
  { id: 'home', title: 'Home', icon: Home, filledIcon: HomeFill },
  { id: 'calendar', title: 'Calendar', icon: Calendar, filledIcon: CalendarFill },
  { id: 'notes', title: 'Notes', icon: Notebook, filledIcon: NotebookFill },
  { id: 'handbook-setup', title: 'Create Handbook', icon: Notebook, filledIcon: NotebookFill, fullScreen: true },
  { id: 'timetable', title: 'Timetable', icon: Calendar, filledIcon: CalendarFill },
  { id: 'manual-timetable', title: 'Manual timetable', icon: Calendar, filledIcon: CalendarFill, width: 'wide-form' },
  { id: 'components', title: 'Components', icon: GridSquares, filledIcon: GridSquaresFill },
  { id: 'account', title: 'Account', icon: User, width: 'form' },
];
