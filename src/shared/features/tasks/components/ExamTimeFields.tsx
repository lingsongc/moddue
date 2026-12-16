// An exam's date, start time and end time. All three are required, so there is no switch to turn them off.
import type { DateValue, TimeValue } from 'react-aria-components';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { TimePicker } from '../../../components/Fields/TimePicker';

type FieldState<T> = { value: T | null; onChange(value: T | null): void; error?: string | null };
type ExamTimeFieldsProps = { date: FieldState<DateValue>; start: FieldState<TimeValue>; end: FieldState<TimeValue>; wheelDefault: TimeValue };

export function ExamTimeFields({ date, start, end, wheelDefault }: ExamTimeFieldsProps) {
  return (
    <>
      <FieldPair kind="date-time">
        <DatePicker id="task-deadline-date" label="Date" value={date.value} onChange={date.onChange}
          validationBehavior="aria" isInvalid={Boolean(date.error)} errorMessage={date.error ?? undefined} />
      </FieldPair>
      <FieldPair kind="compact">
        <TimePicker id="task-exam-start" label="Start Time" value={start.value} wheelDefault={wheelDefault} onChange={start.onChange}
          validationBehavior="aria" isInvalid={Boolean(start.error)} errorMessage={start.error ?? undefined} />
        <TimePicker id="task-exam-end" label="End Time" value={end.value} wheelDefault={start.value ?? wheelDefault} onChange={end.onChange}
          validationBehavior="aria" isInvalid={Boolean(end.error)} errorMessage={end.error ?? undefined} />
      </FieldPair>
    </>
  );
}
