// Top-level pages and which destinations are limited to the desktop sidebar.
import type { CustomIcon } from '../components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'more' | 'components' | 'handbook-setup' | 'manual-timetable';

export const pages: { id: PageId; title: string; shortTitle?: string; icon: CustomIcon; desktopOnly?: boolean }[] = [
  { id: 'home', title: 'Home', icon: 'home' },
  { id: 'calendar', title: 'Calendar', icon: 'calendar' },
  { id: 'notes', title: 'Notes', icon: 'notebook' },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: 'grid-squares' },
  { id: 'handbook-setup', title: 'Create Handbook', icon: 'notebook', desktopOnly: true },
  { id: 'manual-timetable', title: 'Manual timetable', icon: 'calendar', desktopOnly: true },
  { id: 'components', title: 'Components', icon: 'grid-squares', desktopOnly: true },
];
