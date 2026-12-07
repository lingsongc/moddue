// App view pages: the navigation destinations, pages opened from More, and Handbook setup opened full screen. Form pages
// keep a readable column in wide windows.
import type { CustomIcon } from '../shared/components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'more' | 'handbook-setup' | 'timetable' | 'manual-timetable';

export const pages: { id: PageId; title: string; shortTitle?: string; icon: CustomIcon; inNavigation?: boolean; width?: 'form' | 'wide-form'; fullScreen?: boolean }[] = [
  { id: 'home', title: 'Home', icon: 'home', inNavigation: true },
  { id: 'calendar', title: 'Calendar', icon: 'calendar', inNavigation: true },
  { id: 'notes', title: 'Notes', icon: 'notebook', inNavigation: true },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: 'grid-squares', inNavigation: true, width: 'form' },
  { id: 'handbook-setup', title: 'Create Handbook', icon: 'notebook', fullScreen: true },
  { id: 'timetable', title: 'Timetable', icon: 'calendar' },
  { id: 'manual-timetable', title: 'Manual timetable', icon: 'calendar', width: 'wide-form' },
];
