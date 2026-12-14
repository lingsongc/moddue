// Event fields for capture and editing: dates are required, and an event without times is a full-day event.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getLocalTimeZone, parseDate, parseTime, type CalendarDate } from '@internationalized/date';
import { VisuallyHidden, type DateValue, type TimeValue } from 'react-aria-components';
import { timeToClock } from '../../../time/clockTime';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { EntryDescription, EntryModule, EntryTitle, EntryType, type EntryFieldsState, type EntryTypeState } from '../../entries/components/EntryFields';
import styles from '../../entries/components/EntryForm.module.css';
import { useEntrySave } from '../../entries/useEntrySave';
import { clockChangeErrors, earliestYear } from '../../tasks/domain/task';
import type { EntryKind } from '../../tasks/taskActions';
import type { EditableEvent } from '../data-access/eventRepository';
import { eventRepository } from '../data-access/eventStore';
import { createEventWhen, eventWhenEntry, EventWhenError, type EventRecord, type EventWhen, type EventWhenProblem } from '../domain/event';

type EventFormProps = { id?: string; fields: EntryFieldsState; typeField: EntryTypeState; onKindChange?(kind: EntryKind): void; editing?: EditableEvent; initialDate?: CalendarDate; onSaved(event: EventRecord): void; onSavingChange?(saving: boolean): void; children?: ReactNode };

type Field = EventWhenProblem['field'];
type FormProblem = { field: Field; reason: EventWhenProblem['reason'] | 'incomplete' };

const defaultStart = parseTime('09:00');
const problemText: Record<Field, Partial<Record<FormProblem['reason'], string>>> = {
  dates: {
    required: 'Choose the event dates.',
    incomplete: 'Finish the start and end dates.',
    invalid: `Enter dates from ${earliestYear} onwards.`,
    order: 'The end date must be on or after the start date.',
  },
  startTime: { incomplete: 'Finish the start time.', required: 'Enter a start time.', ...clockChangeErrors },
  endTime: { incomplete: 'Finish the end time.', required: 'Enter an end time.', order: 'The end must be after the start.', ...clockChangeErrors },
};
const fieldIds: Record<Field, string> = { dates: 'event-dates', startTime: 'event-start-time', endTime: 'event-end-time' };
const fieldOrder: Field[] = ['dates', 'startTime', 'endTime'];

export function EventForm({ id: formId, fields, typeField, onKindChange, editing, initialDate, onSaved, onSavingChange, children }: EventFormProps) {
  const [initial] = useState(() => editing ? eventWhenEntry(editing.record.when, getLocalTimeZone()) : null);
  const [dates, setDates] = useState<{ start: DateValue; end: DateValue } | null>(
    initial ? { start: parseDate(initial.startDate), end: parseDate(initial.endDate) } : initialDate ? { start: initialDate, end: initialDate } : null);
  const [hasTimes, setHasTimes] = useState(Boolean(initial?.startTime));
  const [startTime, setStartTime] = useState<TimeValue | null>(initial?.startTime ? parseTime(initial.startTime) : null);
  const [endTime, setEndTime] = useState<TimeValue | null>(initial?.endTime ? parseTime(initial.endTime) : null);
  const [submitted, setSubmitted] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { failure, clearFailure, isSaving, save } = useEntrySave('event', onSavingChange);

  async function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving()) return;
    setSubmitted(true);
    clearFailure();
    setProblem(null);
    const { title, moduleId, description } = fields.values();
    if (!title) return focus('input[name="title"]');
    const unfinished = fieldOrder.find(isUnfinished);
    if (unfinished) return report({ field: unfinished, reason: 'incomplete' });
    if (!dates) return report({ field: 'dates', reason: 'required' });
    if (hasTimes && !startTime) return report({ field: 'startTime', reason: 'required' });
    if (hasTimes && !endTime) return report({ field: 'endTime', reason: 'required' });
    const entry = { startDate: dates.start.toString(), endDate: dates.end.toString(),
      startTime: hasTimes && startTime ? timeToClock(startTime) : null, endTime: hasTimes && endTime ? timeToClock(endTime) : null };
    let when: EventWhen;
    try {
      // Unchanged dates keep the timezone they were entered in.
      when = initial && JSON.stringify(entry) === JSON.stringify(initial) ? editing!.record.when : createEventWhen(entry, getLocalTimeZone());
    } catch (error) {
      if (!(error instanceof EventWhenError)) throw error;
      return report(error.problem);
    }
    const saved = await save({ title, moduleId, when, description }, editing?.record, {
      create: (id, draft) => eventRepository.save({ id, ...draft }),
      change: (changed, requestId) => eventRepository.change(editing!, { kind: 'patch', fields: changed }, requestId),
    });
    if (saved) onSaved(saved);
  }

  // A half-typed date or time isn't reported by its field, whose value stays as it was, so the parts shown are checked.
  function isUnfinished(field: Field) {
    const parts = [...form.current?.querySelectorAll(`#${fieldIds[field]} [role="spinbutton"]`) ?? []];
    const filled = parts.filter(part => part.hasAttribute('aria-valuenow')).length;
    return filled > 0 && filled < parts.length;
  }

  function report(found: FormProblem) {
    setProblem(found);
    focus(`#${fieldIds[found.field]} [role="spinbutton"]`);
  }

  // Any edit dismisses the errors, because one date or time can settle a problem shown on another.
  function edited<T>(update: (value: T) => void) {
    return (value: T) => { update(value); setProblem(null); clearFailure(); };
  }

  function focus(selector: string) {
    form.current?.querySelector<HTMLElement>(selector)?.focus();
  }

  const fieldProps = (field: Field) => ({ id: fieldIds[field], validationBehavior: 'aria' as const,
    isInvalid: problem?.field === field, errorMessage: problem?.field === field ? problemText[field][problem.reason] : undefined });

  return (
    <form ref={form} id={formId} className={styles.form} aria-label={editing ? 'Edit event' : 'Create event'} onSubmit={saveEvent} noValidate>
      <EntryTitle fields={fields} onEdit={clearFailure} placeholder="Event title" autoFocus={Boolean(editing)}
        error={submitted && !fields.title.trim() ? 'Enter an event title.' : null} />
      {onKindChange
        ? <FieldPair kind="compact">
            <EntryModule fields={fields} onEdit={clearFailure} />
            <EntryType {...typeField} fields={fields} kind="event" onKindChange={onKindChange} onEdit={clearFailure} />
          </FieldPair>
        : <EntryModule fields={fields} onEdit={clearFailure} />}
      <DateRangePicker {...fieldProps('dates')} label="Dates" value={dates} onChange={edited(setDates)} />
      <section className={styles.section} aria-labelledby="event-times-heading">
        <div className={styles.sectionHeading}>
          <h2 id="event-times-heading">Time</h2>
          <Switch isSelected={hasTimes} onChange={edited(setHasTimes)}>
            <VisuallyHidden elementType="span">Set start and end times</VisuallyHidden>
          </Switch>
        </div>
        {hasTimes && <FieldPair kind="compact">
          <TimePicker {...fieldProps('startTime')} label="Start time" value={startTime} wheelDefault={defaultStart}
            onChange={edited(setStartTime)} />
          <TimePicker {...fieldProps('endTime')} label="End time" value={endTime} wheelDefault={startTime ?? defaultStart}
            onChange={edited(setEndTime)} />
        </FieldPair>}
      </section>
      <EntryDescription fields={fields} onEdit={clearFailure} />

      {failure && <InlineNotice tone="error" announcement="assertive">{failure}</InlineNotice>}
      {children}
    </form>
  );
}
