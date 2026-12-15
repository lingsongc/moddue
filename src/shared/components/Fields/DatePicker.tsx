// Shared date field with a calendar popover.
import { useRef } from 'react';
import {
  DatePicker as AriaDatePicker, Label, Group, DateInput, DateSegment,
  type DatePickerProps as AriaDatePickerProps, type DateValue,
} from 'react-aria-components';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { CalendarButtons, CalendarPopover } from './CalendarPickerParts';
import { FieldSupport } from './FieldSupport';
import styles from './Fields.module.css';

type DatePickerProps = Omit<AriaDatePickerProps<DateValue>, 'children' | 'className' | 'granularity' | 'shouldForceLeadingZeros'> & {
  label: string;
  description?: string;
  errorMessage?: string;
};
export function DatePicker({ label, description, errorMessage, isRequired = true, ...props }: DatePickerProps) {
  const inputRef = useRef<HTMLDivElement>(null);
  const { fieldRef, onOpenChange, popoverStyle } = useFieldPopoverStyle();

  return (
    <AriaDatePicker {...props} isRequired={isRequired} ref={fieldRef} granularity="day" shouldForceLeadingZeros className={styles.field}
      onOpenChange={isOpen => onOpenChange(isOpen, props.onOpenChange)}>
      {({ state }) => <>
        <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>
        <Group className={styles.control}>
          <DateInput ref={inputRef} className={styles.dateInput}>
            {segment => <DateSegment segment={segment} className={styles.segment} />}
          </DateInput>
          <CalendarButtons label={label} canClear={Boolean(state.value) && !isRequired} isDisabled={props.isDisabled}
            isReadOnly={props.isReadOnly} inputRef={inputRef} onClear={() => state.setValue(null)} />
        </Group>
        <FieldSupport description={description} errorMessage={errorMessage} />
        <CalendarPopover label={label} style={popoverStyle} />
      </>}
    </AriaDatePicker>
  );
}
