// Shared 24-hour time field with a popover of looping hour and minute wheels.
import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { Time } from '@internationalized/date';
import {
  TimeField, Label, Group, DateInput, DateSegment, Button,
  DialogTrigger, Popover, Dialog,
  type TimeFieldProps, type TimeValue,
} from 'react-aria-components';
import { WheelPicker, WheelPickerWrapper } from '@ncdai/react-wheel-picker';
import '@ncdai/react-wheel-picker/style.css';
import { Clock, X } from '@keyline-icons/react';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { FieldSupport } from './FieldSupport';
import { minuteOptions, stepMinute, wheelChoice } from './timePickerMinutes';
import styles from './Fields.module.css';

type TimePickerProps = Omit<TimeFieldProps<TimeValue>, 'children' | 'className' | 'value' | 'defaultValue'> & {
  label: string;
  value: TimeValue | null;
  /** Where the wheels start while the field is empty. */
  wheelDefault?: TimeValue;
  minuteStep?: number;
  description?: string;
  errorMessage?: string;
};

type TimeWheelProps = { label: string; value: number; values: number[]; onChange: (value: number) => void; onConfirm: () => void };
const wheelRowHeight = 48;
// Rows around the whole cylinder; about five of them face the front.
const wheelRows = 16;
const hours = Array.from({ length: 24 }, (_, hour) => hour);
export function TimePicker({ label, value, wheelDefault, minuteStep = 1, description, errorMessage, isRequired = true, ...props }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const { fieldRef, onOpenChange, popoverStyle } = useFieldPopoverStyle();
  const base = value ?? wheelDefault ?? new Time();
  const minutes = useMemo(() => minuteOptions(minuteStep), [minuteStep]);
  // A glide can report after the popover has closed, so each wheel change builds on the latest time.
  const latest = useRef(base);
  latest.current = base;
  const choose = (part: { hour?: number; minute?: number }) => {
    latest.current = latest.current.set(part);
    props.onChange?.(latest.current);
  };

  return (
    <TimeField {...props} isRequired={isRequired} ref={fieldRef} value={value} granularity="minute" hourCycle={24} shouldForceLeadingZeros className={styles.field}>
      {({ state }) => <>
      <Label className={styles.label}>{label}{!isRequired && ' (Optional)'}</Label>
      <Group ref={controlRef} className={styles.control}>
        <DateInput ref={inputRef} className={styles.dateInput}>
          {/* React Aria's time field has no minute step, so minute Up/Down are caught before it sees them. */}
          {segment => segment.type === 'minute' ? <span className={styles.segmentCapture} onKeyDownCapture={event => {
            if (!segment.isEditable || props.isReadOnly || props.isDisabled || minutes.length === 60 ||
              (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
            event.preventDefault();
            event.stopPropagation();
            state.setSegment('minute', stepMinute(segment.value ?? base.minute, event.key === 'ArrowUp' ? 1 : -1, minuteStep));
          }}><DateSegment segment={segment} className={styles.segment} /></span> : <DateSegment segment={segment} className={styles.segment} />}
        </DateInput>
        {value && !isRequired && !props.isReadOnly && (
          <Button className={styles.iconButton} aria-label={`Clear ${label}`} isDisabled={props.isDisabled} onPress={() => {
            props.onChange?.(null);
            inputRef.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
          }}>
            <X size={20} aria-hidden="true" />
          </Button>
        )}
        <DialogTrigger isOpen={open} onOpenChange={isOpen => onOpenChange(isOpen, setOpen)}>
          <Button className={styles.iconButton} aria-label={`Choose ${label}`} isDisabled={props.isDisabled || props.isReadOnly}>
            <Clock size={20} aria-hidden="true" />
          </Button>
          <Popover triggerRef={controlRef} className={styles.popover} style={popoverStyle} placement="bottom end">
            <Dialog className={styles.dialog} aria-label={`Choose ${label}`}>
              <WheelPickerWrapper className={styles.timeColumns}>
                <TimeWheel label="Hour" values={hours} value={base.hour} onChange={hour => choose({ hour })} onConfirm={() => setOpen(false)} />
                <span className={styles.timeColon} aria-hidden="true">:</span>
                <TimeWheel label="Minute" values={minutes} value={base.minute} onChange={minute => choose({ minute })} onConfirm={() => setOpen(false)} />
              </WheelPickerWrapper>
            </Dialog>
          </Popover>
        </DialogTrigger>
      </Group>
      <FieldSupport description={description} errorMessage={errorMessage} />
      </>}
    </TimeField>
  );
}
// A titled wheel. The mouse wheel and keys are handled here, because the library drops quick steps.
function TimeWheel({ label, value, values, onChange, onConfirm }: TimeWheelProps) {
  const options = useMemo(() => values.map(option => ({ value: option, label: String(option).padStart(2, '0') })), [values]);
  const wheel = useRef<HTMLDivElement | null>(null);
  const step = useRef<(steps: number) => void>(() => {});
  step.current = steps => {
    // The library has to be showing the new value before the roll starts.
    flushSync(() => onChange(wheelChoice(values, value, steps)));
    if (wheel.current) roll(wheel.current, Math.sign(steps));
  };
  const attach = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    wheel.current = element;
    // Screen readers use the time field, so the wheel's numbers are hidden from them.
    element.querySelectorAll('ul').forEach(list => list.setAttribute('aria-hidden', 'true'));
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      step.current(Math.sign(event.deltaY));
    };
    element.addEventListener('wheel', handleWheel, { capture: true, passive: false });
    return () => element.removeEventListener('wheel', handleWheel, true);
  }, []);

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
    if (event.key !== 'Enter' && !(event.key in steps)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') onConfirm();
    else step.current(steps[event.key]);
  }

  // Sensitivity sets how quickly clicks and glides settle; with reduced motion they all but jump.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div role="group" aria-label={label}>
      <span className={styles.timeHeading}>{label}</span>
      <div ref={attach} className={styles.wheel} onKeyDownCapture={handleKey}>
        <WheelPicker key={values.length} infinite visibleCount={wheelRows} optionItemHeight={wheelRowHeight}
          scrollSensitivity={reducedMotion ? 400 : 40} dragSensitivity={reducedMotion ? 100 : 3}
          options={options} value={wheelChoice(values, value)} onValueChange={onChange} />
      </div>
    </div>
  );
}
// Rolls the wheel in from one row back. The offsets add up, so quick steps stay smooth and wrapping rolls one row too.
function roll(wheel: HTMLElement, direction: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const timing: KeyframeAnimationOptions = { duration: 160, easing: 'cubic-bezier(.33, 1, .68, 1)', composite: 'add' };
  wheel.querySelector('[data-rwp-options]')?.animate(
    [{ transform: `rotateX(${-direction * 360 / wheelRows}deg)` }, { transform: 'rotateX(0deg)' }], timing);
  wheel.querySelector('[data-rwp-highlight-list]')?.animate(
    [{ transform: `translateY(${direction * wheelRowHeight}px)` }, { transform: 'translateY(0px)' }], timing);
}
