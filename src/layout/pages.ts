// Top-level pages, which navigation shows each one, which open full screen outside the app shell, and which
// addresses open a different page in the other layout.
import type { ComponentType } from 'react';
import { User, type IconProps } from '@keyline-icons/react';
import type { CustomIcon } from '../components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'more' | 'account' | 'components' | 'handbook-setup' | 'manual-timetable';

export const pages: {
  id: PageId; title: string; shortTitle?: string; icon: CustomIcon | ComponentType<IconProps>;
  desktopOnly?: boolean; mobileOnly?: boolean; fullScreen?: boolean; desktopPage?: PageId; mobilePage?: PageId;
}[] = [
  { id: 'home', title: 'Home', icon: 'home' },
  { id: 'calendar', title: 'Calendar', icon: 'calendar' },
  { id: 'notes', title: 'Notes', icon: 'notebook' },
  { id: 'more', title: 'More apps', shortTitle: 'More', icon: 'grid-squares', mobileOnly: true, desktopPage: 'account' },
  { id: 'handbook-setup', title: 'Create Handbook', icon: 'notebook', desktopOnly: true, fullScreen: true },
  { id: 'manual-timetable', title: 'Manual timetable', icon: 'calendar', desktopOnly: true },
  { id: 'components', title: 'Components', icon: 'grid-squares', desktopOnly: true },
  { id: 'account', title: 'Account', icon: User, desktopOnly: true, mobilePage: 'more' },
];
