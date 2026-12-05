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
};
export function ActionMenu({ items, onAction, triggerLabel }: ActionMenuProps) {
  return (
    <MenuTrigger>
      <Button variant="tonal" width={40} padding={0} expandTouchTarget aria-label={triggerLabel} className={styles.trigger}><span className={styles.triggerIcon}><Icon icon={MoreHorizontal} size={16} strokeWidth={2} /></span></Button>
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
