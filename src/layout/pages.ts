// Top-level pages shown in both navigation bars.
import type { CustomIcon } from '../components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'more';

export const pages: { id: PageId; title: string; shortTitle?: string; icon: CustomIcon }[] = [
  { id: 'home', title: 'Home', icon: 'home' },
  { id: 'calendar', title: 'Calendar', icon: 'calendar' },
  { id: 'notes', title: 'Notes', icon: 'notebook' },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: 'grid-squares' },
];
