// Tabs shown as icons only.
import type { ReactNode } from 'react';
import { Tabs, type TabItem, type TabsProps } from '../Tabs/Tabs';

type IconTabSwitchProps = Omit<TabsProps, 'items' | 'appearance'> & {
  items: (TabItem & { icon: ReactNode })[];
};

export function IconTabSwitch(props: IconTabSwitchProps) {
  return <Tabs {...props} appearance="icons" />;
}
