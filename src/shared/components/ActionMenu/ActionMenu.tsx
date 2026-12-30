// Shared action menu built on React Aria: behind an overflow button, or at the pointer for a right-click.
import { useRef, type ReactNode } from 'react';
import {
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
  SubmenuTrigger,
} from 'react-aria-components';
import { ChevronRight, MoreHorizontal } from '@keyline-icons/react';
import { Button } from '../Button/Button';
import styles from './ActionMenu.module.css';

export type ActionMenuItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  isDisabled?: boolean;
  isDestructive?: boolean;
  isAttention?: boolean;
  separatorBefore?: boolean;
  children?: ActionMenuItem[];
};

type ActionMenuProps = {
  items: ActionMenuItem[];
  onAction(id: string): void;
  triggerLabel: string;
  triggerStyle?: 'primary' | 'tonal' | 'plain';
  /** In place of the style's own colour. */
  triggerColor?: string;
  triggerIcon?: ReactNode;
  triggerSize?: 'default' | 'compact' | 'small';
  isDisabled?: boolean;
  /** Shows the attention dot; say why in the trigger label. */
  isMarked?: boolean;
};
export function ActionMenu({ items, onAction, triggerLabel, triggerStyle = 'tonal', triggerColor, triggerIcon = <MoreHorizontal />, triggerSize = 'default', isDisabled = false, isMarked }: ActionMenuProps) {
  return (
    <MenuTrigger>
      <Button variant={triggerStyle} color={triggerColor ?? (triggerStyle === 'plain' ? 'var(--text-secondary)' : undefined)}
        height={triggerSize === 'compact' ? 28 : triggerSize === 'small' ? 32 : undefined} iconOnly icon={<>{triggerIcon}{isMarked && <span className={styles.dot} />}</>} expandTouchTarget
        aria-label={triggerLabel} isDisabled={isDisabled} className={triggerSize === 'default' ? styles.trigger : undefined} />
      <Popover className={styles.popover}>
        <ActionList items={items} label={triggerLabel} onAction={onAction} />
      </Popover>
    </MenuTrigger>
  );
}

type ContextMenuProps = { at: { x: number; y: number }; label: string; items: ActionMenuItem[]; onAction(id: string): void; onClose(): void };

/** The same menu opened at a point of the window. */
export function ContextMenu({ at, label, items, onAction, onClose }: ContextMenuProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  return <>
    <span ref={anchor} aria-hidden="true" style={{ position: 'fixed', insetInlineStart: at.x, insetBlockStart: at.y }} />
    <Popover triggerRef={anchor} isOpen placement="bottom start" offset={0} aria-label={label} className={styles.popover} onOpenChange={open => { if (!open) onClose(); }}>
      <ActionList items={items} label={label} onAction={id => { onClose(); onAction(id); }} />
    </Popover>
  </>;
}

function ActionList({ items, label, onAction }: { items: ActionMenuItem[]; label: string; onAction(id: string): void }) {
  return <Menu aria-label={label} className={styles.menu} autoFocus="first" onAction={(key) => onAction(String(key))}>
    {items.flatMap((item, index) => {
      const entry = <MenuItem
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
        {item.children && <ChevronRight className={styles.submenuArrow} size={16} aria-hidden="true" />}
      </MenuItem>;
      return [
        ...item.separatorBefore && index > 0 ? [<Separator key={`${item.id}-separator`} className={styles.separator} />] : [],
        item.children ? <SubmenuTrigger key={item.id}>
          {entry}
          <Popover className={styles.popover}>
            <ActionList items={item.children} label={item.label} onAction={onAction} />
          </Popover>
        </SubmenuTrigger> : entry,
      ];
    })}
  </Menu>;
}
