// Shared date field with a calendar popover.
import { useRef } from 'react';
import {
  DatePicker as AriaDatePicker, Label, Group, DateInput, DateSegment,
  Button, Popover, Dialog,
  type DatePickerProps as AriaDatePickerProps, type DateValue,
} from 'react-aria-components';
import { X } from '@keyline-icons/react';
import { Icon } from '../Icon';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { PickerCalendar } from './PickerCalendar';
import { FieldSupport } from './FieldSupport';
import styles from './Fields.module.css';

type DatePickerProps = Omit<AriaDatePickerProps<DateValue>, 'children' | 'className'> & {
  label: string;
  description?: string;
  errorMessage?: string;
};
export function DatePicker({ label, description, errorMessage, isRequired = true, ...props }: DatePickerProps) {
  const inputRef = useRef<HTMLDivElement>(null);
  const { fieldRef, onOpenChange, popoverStyle } = useFieldPopoverStyle();

  return (
    <AriaDatePicker {...props} isRequired={isRequired} ref={fieldRef} granularity="day" className={styles.field}
      onOpenChange={isOpen => onOpenChange(isOpen, props.onOpenChange)}>
      {({ state }) => <>
        <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>
        <Group className={styles.control}>
          <DateInput ref={inputRef} className={styles.dateInput}>
            {segment => <DateSegment segment={segment} className={styles.segment} />}
          </DateInput>
          {state.value && !isRequired && !props.isReadOnly && (
            <Button slot={null} className={styles.iconButton} aria-label={`Clear ${label}`} isDisabled={props.isDisabled} onPress={() => {
              state.setValue(null);
              inputRef.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
            }}>
              <Icon size={20} icon={X} aria-hidden="true" />
            </Button>
          )}
          <Button className={styles.iconButton} aria-label={`Choose ${label}`}>
            <Icon size={20} icon="calendar" aria-hidden="true" />
          </Button>
        </Group>
        <FieldSupport description={description} errorMessage={errorMessage} />
        <Popover className={`${styles.popover} ${styles.calendarPopover}`} style={popoverStyle} placement="bottom end">
          <Dialog className={styles.dialog} aria-label={`Choose ${label}`}>
            <PickerCalendar />
          </Dialog>
        </Popover>
      </>}
    </AriaDatePicker>
  );
}
