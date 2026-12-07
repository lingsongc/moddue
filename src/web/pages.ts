// Web view pages: each is a sidebar destination, and Handbook setup opens full screen outside the shell. Form pages keep a
// centred column, wider for the Manual timetable editor.
import type { ComponentType } from 'react';
import { User, type IconProps } from '@keyline-icons/react';
import type { CustomIcon } from '../shared/components/Icon';

export type PageId = 'home' | 'calendar' | 'notes' | 'handbook-setup' | 'timetable' | 'manual-timetable' | 'components' | 'account';

export const pages: { id: PageId; title: string; icon: CustomIcon | ComponentType<IconProps>; width?: 'form' | 'wide-form'; fullScreen?: boolean }[] = [
  { id: 'home', title: 'Home', icon: 'home' },
  { id: 'calendar', title: 'Calendar', icon: 'calendar' },
  { id: 'notes', title: 'Notes', icon: 'notebook' },
  { id: 'handbook-setup', title: 'Create Handbook', icon: 'notebook', fullScreen: true },
  { id: 'timetable', title: 'Timetable', icon: 'calendar' },
  { id: 'manual-timetable', title: 'Manual timetable', icon: 'calendar', width: 'wide-form' },
  { id: 'components', title: 'Components', icon: 'grid-squares' },
  { id: 'account', title: 'Account', icon: User, width: 'form' },
];
