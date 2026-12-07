// Shared overflow action menu built on React Aria.
import type { ReactNode } from 'react';
import {
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from 'react-aria-components';
import { MoreHorizontal } from '@keyline-icons/react';
import { Button } from '../Button/Button';
import { Icon } from '../Icon';
import styles from './ActionMenu.module.css';

type ActionMenuItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  isDisabled?: boolean;
  isDestructive?: boolean;
};

type ActionMenuProps = {
  items: ActionMenuItem[];
  onAction(id: string): void;
  triggerLabel: string;
  triggerStyle?: 'tonal' | 'plain';
  triggerSize?: 'default' | 'compact';
};
export function ActionMenu({ items, onAction, triggerLabel, triggerStyle = 'tonal', triggerSize = 'default' }: ActionMenuProps) {
  return (
    <MenuTrigger>
      <Button variant={triggerStyle === 'plain' ? 'text' : 'tonal'} color={triggerStyle === 'plain' ? 'var(--text-secondary)' : undefined}
        height={triggerSize === 'compact' ? 28 : undefined} iconOnly iconSize={16} icon={<Icon icon={MoreHorizontal} />} expandTouchTarget
        aria-label={triggerLabel} className={triggerSize === 'compact' ? undefined : styles.trigger} />
      <Popover className={styles.popover}>
        <Menu aria-label={triggerLabel} className={styles.menu} onAction={(key) => onAction(String(key))}>
          {items.map((item) => (
            <MenuItem
              key={item.id}
              id={item.id}
              isDisabled={item.isDisabled}
              textValue={item.label}
              className={styles.item}
              data-destructive={item.isDestructive || undefined}
            >
              {item.icon && <span className={styles.icon} aria-hidden="true">{item.icon}</span>}
              <span className={styles.label}>{item.label}</span>
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
