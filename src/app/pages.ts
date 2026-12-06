// App view pages: the bottom bar destinations, pages opened from More, and Handbook setup opened full screen.
import type { CustomIcon } from '../shared/components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'more' | 'handbook-setup' | 'manual-timetable';

export const pages: { id: PageId; title: string; shortTitle?: string; icon: CustomIcon; inBottomBar?: boolean; fullScreen?: boolean }[] = [
  { id: 'home', title: 'Home', icon: 'home', inBottomBar: true },
  { id: 'calendar', title: 'Calendar', icon: 'calendar', inBottomBar: true },
  { id: 'notes', title: 'Notes', icon: 'notebook', inBottomBar: true },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: 'grid-squares', inBottomBar: true },
  { id: 'handbook-setup', title: 'Create Handbook', icon: 'notebook', fullScreen: true },
  { id: 'manual-timetable', title: 'Manual timetable', icon: 'calendar' },
];
