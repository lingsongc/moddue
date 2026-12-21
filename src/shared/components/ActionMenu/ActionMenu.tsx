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
import styles from './ActionMenu.module.css';

type ActionMenuItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  isDisabled?: boolean;
  isDestructive?: boolean;
  isAttention?: boolean;
};

type ActionMenuProps = {
  items: ActionMenuItem[];
  onAction(id: string): void;
  triggerLabel: string;
  triggerStyle?: 'tonal' | 'plain';
  triggerSize?: 'default' | 'compact' | 'small';
  isDisabled?: boolean;
  /** Shows the attention dot; say why in the trigger label. */
  isMarked?: boolean;
};
export function ActionMenu({ items, onAction, triggerLabel, triggerStyle = 'tonal', triggerSize = 'default', isDisabled = false, isMarked }: ActionMenuProps) {
  return (
    <MenuTrigger>
      <Button variant={triggerStyle} color={triggerStyle === 'plain' ? 'var(--text-secondary)' : undefined}
        height={triggerSize === 'compact' ? 28 : triggerSize === 'small' ? 32 : undefined} iconOnly icon={<><MoreHorizontal />{isMarked && <span className={styles.dot} />}</>} expandTouchTarget
        aria-label={triggerLabel} isDisabled={isDisabled} className={triggerSize === 'default' ? styles.trigger : undefined} />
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
              data-attention={item.isAttention || undefined}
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
