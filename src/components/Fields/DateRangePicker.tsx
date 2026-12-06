// Shared editable date range with one label and a range calendar popover.
import { useRef } from 'react';
import {
  DateRangePicker as AriaDateRangePicker, I18nProvider, Label, Group, DateInput, DateSegment,
  Button, Popover, Dialog, type DateRangePickerProps as AriaDateRangePickerProps, type DateValue,
} from 'react-aria-components';
import { X } from '@keyline-icons/react';
import { Icon } from '../Icon';
import { PickerCalendar } from './PickerCalendar';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { FieldSupport } from './FieldSupport';
import styles from './Fields.module.css';

type DateRangePickerProps = Omit<AriaDateRangePickerProps<DateValue>, 'children' | 'className' | 'granularity' | 'shouldForceLeadingZeros'> & {
  label: string;
  description?: string;
  errorMessage?: string;
};

export function DateRangePicker({ label, description, errorMessage, isRequired = true, ...props }: DateRangePickerProps) {
  const inputRef = useRef<HTMLDivElement>(null);
  const { fieldRef, onOpenChange, popoverStyle } = useFieldPopoverStyle();

  return (
    <I18nProvider locale="en-GB-u-ca-gregory">
      <AriaDateRangePicker {...props} isRequired={isRequired} ref={fieldRef} granularity="day" shouldForceLeadingZeros
        className={styles.field} onOpenChange={isOpen => onOpenChange(isOpen, props.onOpenChange)}>
        {({ state }) => <>
          <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>
          <Group className={styles.control}>
            <div className={styles.rangeInput}>
              <DateInput slot="start" ref={inputRef} className={styles.dateInput}>
                {segment => <DateSegment segment={segment} className={styles.segment}>
                  {segment.text}
                </DateSegment>}
              </DateInput>
              <span aria-hidden="true" className={styles.rangeSeparator}> - </span>
              <DateInput slot="end" className={styles.dateInput}>
                {segment => <DateSegment segment={segment} className={styles.segment}>
                  {segment.text}
                </DateSegment>}
              </DateInput>
            </div>
            {state.value && !isRequired && !props.isReadOnly && (
              <Button slot={null} className={styles.iconButton} aria-label={`Clear ${label}`} isDisabled={props.isDisabled} onPress={() => {
                state.setValue(null);
                inputRef.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
              }}>
                <Icon size={20} icon={X} aria-hidden="true" />
              </Button>
            )}
            <Button className={styles.iconButton} aria-label={`Choose ${label}`} isDisabled={props.isDisabled || props.isReadOnly}>
              <Icon size={20} icon="calendar" aria-hidden="true" />
            </Button>
          </Group>
          <FieldSupport description={description} errorMessage={errorMessage} />
          <Popover className={`${styles.popover} ${styles.calendarPopover}`} style={popoverStyle} placement="bottom end">
            <Dialog className={styles.dialog} aria-label={`Choose ${label}`}>
              <PickerCalendar range />
            </Dialog>
          </Popover>
        </>}
      </AriaDateRangePicker>
    </I18nProvider>
  );
}
