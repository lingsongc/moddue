// A button that opens a menu to choose one of a few values, with the current one marked. The button is the child.
import type { ReactNode } from 'react';
import { Menu, MenuItem, MenuTrigger, Popover, type PopoverProps } from 'react-aria-components';
import styles from '../ActionMenu/ActionMenu.module.css';

type ChoiceMenuProps<Value extends string | number> = {
  label: string;
  choices: readonly { value: Value; label: string; icon?: ReactNode }[];
  /** Nothing is marked when it isn't one of the choices. */
  value: Value | null;
  onChoose(value: Value): void;
  placement?: PopoverProps['placement'];
  children: ReactNode;
};

export function ChoiceMenu<Value extends string | number>({ label, choices, value, onChoose, placement, children }: ChoiceMenuProps<Value>) {
  return <MenuTrigger>
    {children}
    <Popover className={styles.popover} placement={placement}>
      <Menu className={styles.menu} aria-label={label} selectionMode="single" disallowEmptySelection
        selectedKeys={choices.some(choice => choice.value === value) ? [String(value)] : []}
        onAction={key => { const choice = choices.find(item => String(item.value) === key); if (choice) onChoose(choice.value); }}>
        {choices.map(choice => <MenuItem key={choice.value} id={String(choice.value)} textValue={choice.label} className={styles.item}>
          {choice.icon && <span className={styles.icon} aria-hidden="true">{choice.icon}</span>}
          <span className={styles.label}>{choice.label}</span>
        </MenuItem>)}
      </Menu>
    </Popover>
  </MenuTrigger>;
}
