// Clear and calendar buttons and the calendar popover shared by the date and date-range fields.
import type { CSSProperties, RefObject } from 'react';
import { Button, Popover, Dialog } from 'react-aria-components';
import { X } from '@keyline-icons/react';
import { Icon } from '../Icon';
import { PickerCalendar } from './PickerCalendar';
import styles from './Fields.module.css';

type CalendarButtonsProps = {
  label: string;
  canClear: boolean;
  isDisabled?: boolean;
  isReadOnly?: boolean;
  inputRef: RefObject<HTMLDivElement | null>;
  onClear: () => void;
};

export function CalendarButtons({ label, canClear, isDisabled, isReadOnly, inputRef, onClear }: CalendarButtonsProps) {
  return <>
    {canClear && !isReadOnly && (
      <Button slot={null} className={styles.iconButton} aria-label={`Clear ${label}`} isDisabled={isDisabled} onPress={() => {
        onClear();
        inputRef.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
      }}>
        <Icon size={20} icon={X} aria-hidden="true" />
      </Button>
    )}
    <Button className={styles.iconButton} aria-label={`Choose ${label}`} isDisabled={isDisabled || isReadOnly}>
      <Icon size={20} icon="calendar" aria-hidden="true" />
    </Button>
  </>;
}

export function CalendarPopover({ label, style, range = false }: { label: string; style?: CSSProperties; range?: boolean }) {
  return (
    <Popover className={`${styles.popover} ${styles.calendarPopover}`} style={style} placement="bottom end">
      <Dialog className={styles.dialog} aria-label={`Choose ${label}`}>
        <PickerCalendar range={range} />
      </Dialog>
    </Popover>
  );
}
