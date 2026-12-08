// Shared 24-hour time field with a popover of looping hour and minute wheels.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Time } from '@internationalized/date';
import {
  TimeField, Label, Group, DateInput, DateSegment, Button,
  DialogTrigger, Popover, Dialog,
  type TimeFieldProps, type TimeValue,
} from 'react-aria-components';
import { Clock, X } from '@keyline-icons/react';
import { useFieldPopoverStyle } from './useFieldPopoverStyle';
import { FieldSupport } from './FieldSupport';
import { minuteOptions, stepMinute } from './timePickerMinutes';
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
const wheelCopies = 5;
const hours = Array.from({ length: 24 }, (_, hour) => hour);
export function TimePicker({ label, value, wheelDefault, minuteStep = 1, description, errorMessage, isRequired = true, ...props }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const { fieldRef, onOpenChange, popoverStyle } = useFieldPopoverStyle();
  const base = value ?? wheelDefault ?? new Time();
  const minutes = minuteOptions(minuteStep);

  return (
    <TimeField {...props} isRequired={isRequired} ref={fieldRef} value={value} granularity="minute" hourCycle={24} className={styles.field}>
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
              <div className={styles.timeColumns}>
                <TimeWheel label="Hour" values={hours} value={base.hour} onChange={hour => props.onChange?.(base.set({ hour }))} onConfirm={() => setOpen(false)} />
                <span className={styles.timeColon} aria-hidden="true">:</span>
                <TimeWheel label="Minute" values={minutes} value={base.minute} onChange={minute => props.onChange?.(base.set({ minute }))} onConfirm={() => setOpen(false)} />
              </div>
            </Dialog>
          </Popover>
        </DialogTrigger>
      </Group>
      <FieldSupport description={description} errorMessage={errorMessage} />
      </>}
    </TimeField>
  );
}
// Shows five copies of the values and recentres on the middle copy so scrolling loops.
function TimeWheel({ label, value, values, onChange, onConfirm }: TimeWheelProps) {
  const count = values.length;
  // A typed value between choices starts the wheel at the preceding choice.
  const selectedIndex = values.reduce((selected, option, index) => option <= value ? index : selected, 0);
  const previousCount = useRef(count);
  const viewport = useRef<HTMLDivElement>(null);
  const index = useRef(count * 2 + selectedIndex);
  const logicalValue = useRef(selectedIndex);
  const initialised = useRef(false);
  const animation = useRef<number | undefined>(undefined);
  const unlockFrame = useRef<number | undefined>(undefined);
  const programmatic = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const change = useRef<(index: number) => void>(() => {});
  useLayoutEffect(() => { change.current = index => onChange(values[index]); });

  useLayoutEffect(() => {
    if (!initialised.current || logicalValue.current !== selectedIndex || previousCount.current !== count) {
      stopAnimation();
      logicalValue.current = selectedIndex;
      previousCount.current = count;
      // Positioning the wheel fires a scroll event that must not count as a choice.
      programmatic.current = true;
      recentre();
      initialised.current = true;
    }
  }, [selectedIndex, count]);

  useEffect(() => () => {
    clearTimeout(settleTimer.current);
    if (animation.current !== undefined) cancelAnimationFrame(animation.current);
    if (unlockFrame.current !== undefined) cancelAnimationFrame(unlockFrame.current);
    initialised.current = false;
  }, []);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      choose(index.current + Math.sign(event.deltaY));
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [count]);
  function stopAnimation() {
    if (animation.current !== undefined) cancelAnimationFrame(animation.current);
    if (unlockFrame.current !== undefined) cancelAnimationFrame(unlockFrame.current);
    animation.current = undefined;
    unlockFrame.current = undefined;
    programmatic.current = false;
    viewport.current?.removeAttribute('data-animating');
    clearTimeout(settleTimer.current);
  }
  function recentre() {
    const element = viewport.current;
    if (!element) return;
    index.current = count * 2 + logicalValue.current;
    element.scrollTop = index.current * wheelRowHeight;
    element.removeAttribute('data-animating');
    unlockFrame.current = requestAnimationFrame(() => { programmatic.current = false; });
  }

  function choose(next: number) {
    const element = viewport.current;
    if (!element) return;
    stopAnimation();
    if (next < count || next >= count * 4) {
      const shift = next < count ? count * 2 : -count * 2;
      next += shift;
      element.scrollTop += shift * wheelRowHeight;
    }
    index.current = next;
    commit(wrapWheelValue(next, count));
    programmatic.current = true;
    element.setAttribute('data-animating', 'true');
    const start = element.scrollTop;
    const target = next * wheelRowHeight;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.scrollTop = target;
      recentre();
      return;
    }
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 160);
      element.scrollTop = start + (target - start) * (1 - (1 - progress) ** 3);
      if (progress < 1) animation.current = requestAnimationFrame(tick);
      else { animation.current = undefined; recentre(); }
    };
    animation.current = requestAnimationFrame(tick);
  }
  function commit(next: number) {
    if (next === logicalValue.current) return;
    logicalValue.current = next;
    change.current(next);
  }
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onConfirm();
      return;
    }
    const cycleStart = index.current - wrapWheelValue(index.current, count);
    const next: Record<string, number> = {
      ArrowUp: index.current - 1, ArrowDown: index.current + 1,
      PageUp: index.current - 5, PageDown: index.current + 5,
      Home: cycleStart, End: cycleStart + count - 1,
    };
    if (event.key in next) { event.preventDefault(); choose(next[event.key]); }
  }

  // Delegate row clicks; touch scrolling commits separately in handleScroll.
  function handleRowClick(event: MouseEvent<HTMLDivElement>) {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (row) choose(Number(row.dataset.row));
  }

  // Saves touch movement immediately so closing cannot cancel a pending edit.
  function handleScroll() {
    const element = viewport.current;
    if (!element || programmatic.current) return;
    if (element.scrollTop < count * wheelRowHeight) element.scrollTop += count * 2 * wheelRowHeight;
    else if (element.scrollTop >= count * 4 * wheelRowHeight) element.scrollTop -= count * 2 * wheelRowHeight;
    index.current = Math.round(element.scrollTop / wheelRowHeight);
    commit(wrapWheelValue(index.current, count));
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      programmatic.current = true;
      recentre();
    }, 150);
  }

  return (
    <div>
      <span className={styles.timeHeading}>{label}</span>
      <div className={styles.wheel}>
        <div className={styles.wheelBand} />
        <div ref={viewport} className={styles.wheelViewport} role="spinbutton" tabIndex={0}
          aria-label={label} aria-valuemin={values[0]} aria-valuemax={Math.max(values[count - 1], value)} aria-valuenow={value}
          aria-valuetext={String(value).padStart(2, '0')} onKeyDown={handleKey}
          onPointerDown={stopAnimation} onScroll={handleScroll}>
          {/* Wheel rows share one click handler. Keyboard and screen-reader users choose values through the spinbutton,
              so the rows stay hidden from assistive technology. Mouse-down keeps focus where it was. */}
          <div aria-hidden="true" onClick={handleRowClick} onMouseDown={event => event.preventDefault()}>
            {Array.from({ length: count * wheelCopies }, (_, row) => (
              <div key={row} data-row={row} className={styles.wheelValue}
                data-selected={wrapWheelValue(row, count) === selectedIndex || undefined}>
                {String(values[wrapWheelValue(row, count)]).padStart(2, '0')}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function wrapWheelValue(value: number, count: number) {
  return ((value % count) + count) % count;
}
