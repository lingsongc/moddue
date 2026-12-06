// Shared editable date range with one label and a range calendar popover.
import { useRef } from 'react';
import {
  DateRangePicker as AriaDateRangePicker, I18nProvider, Label, Group, DateInput, DateSegment,
  type DateRangePickerProps as AriaDateRangePickerProps, type DateValue,
} from 'react-aria-components';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { CalendarButtons, CalendarPopover } from './CalendarPickerParts';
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
                {segment => <DateSegment segment={segment} className={styles.segment} />}
              </DateInput>
              <span aria-hidden="true" className={styles.rangeSeparator}> - </span>
              <DateInput slot="end" className={styles.dateInput}>
                {segment => <DateSegment segment={segment} className={styles.segment} />}
              </DateInput>
            </div>
            <CalendarButtons label={label} canClear={Boolean(state.value) && !isRequired} isDisabled={props.isDisabled}
              isReadOnly={props.isReadOnly} inputRef={inputRef} onClear={() => state.setValue(null)} />
          </Group>
          <FieldSupport description={description} errorMessage={errorMessage} />
          <CalendarPopover label={label} style={popoverStyle} range />
        </>}
      </AriaDateRangePicker>
    </I18nProvider>
  );
}
