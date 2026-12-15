// Event fields for capture and editing: dates are required, and an event without times is a full-day event.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getLocalTimeZone, parseDate, parseTime, type CalendarDate } from '@internationalized/date';
import { VisuallyHidden, type DateValue, type TimeValue } from 'react-aria-components';
import { timeToClock } from '../../../time/clockTime';
import { DateRangePicker } from '../../../components/Fields/DateRangePicker';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { hasUnfinishedParts } from '../../../components/Fields/unfinishedParts';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { EntryDescription, EntryModule, EntryTitle, EntryType, type EntryFieldsState, type EntryTypeState } from '../../entries/components/EntryFields';
import styles from '../../entries/components/EntryForm.module.css';
import { useEntrySave } from '../../entries/useEntrySave';
import type { EntryKind } from '../../entries/taskActions';
import type { EditableEvent } from '../data-access/eventRepository';
import { eventRepository } from '../data-access/eventStore';
import { createEventWhen, eventWhenEntry, EventWhenError, type EventRecord, type EventWhen } from '../domain/event';
import { eventProblemText, readEventEntry, type EventField, type EventProblem } from '../eventEntry';

type EventFormProps = { id?: string; fields: EntryFieldsState; typeField: EntryTypeState; onKindChange?(kind: EntryKind): void; editing?: EditableEvent; initialDate?: CalendarDate; onSaved(event: EventRecord): void; onSavingChange?(saving: boolean): void; children?: ReactNode };

const defaultStart = parseTime('09:00');
const fieldIds: Record<EventField, string> = { dates: 'event-dates', startTime: 'event-start-time', endTime: 'event-end-time' };
const fieldOrder: EventField[] = ['dates', 'startTime', 'endTime'];

export function EventForm({ id: formId, fields, typeField, onKindChange, editing, initialDate, onSaved, onSavingChange, children }: EventFormProps) {
  const [initial] = useState(() => editing ? eventWhenEntry(editing.record.when, getLocalTimeZone()) : null);
  const [dates, setDates] = useState<{ start: DateValue; end: DateValue } | null>(
    initial ? { start: parseDate(initial.startDate), end: parseDate(initial.endDate) } : initialDate ? { start: initialDate, end: initialDate } : null);
  const [hasTimes, setHasTimes] = useState(Boolean(initial?.startTime));
  const [startTime, setStartTime] = useState<TimeValue | null>(initial?.startTime ? parseTime(initial.startTime) : null);
  const [endTime, setEndTime] = useState<TimeValue | null>(initial?.endTime ? parseTime(initial.endTime) : null);
  const [submitted, setSubmitted] = useState(false);
  const [problem, setProblem] = useState<EventProblem | null>(null);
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
    const read = readEventEntry({
      unfinished: fieldOrder.find(field => hasUnfinishedParts(form.current, fieldIds[field])),
      dates: dates && { start: dates.start.toString(), end: dates.end.toString() },
      hasTimes, startTime: startTime && timeToClock(startTime), endTime: endTime && timeToClock(endTime),
    });
    if ('problem' in read) return report(read.problem);
    const { entry } = read;
    let when: EventWhen;
    try {
      // Unchanged dates keep the timezone they were entered in.
      when = editing && JSON.stringify(entry) === JSON.stringify(initial) ? editing.record.when : createEventWhen(entry, getLocalTimeZone());
    } catch (error) {
      if (!(error instanceof EventWhenError)) throw error;
      return report(error.problem);
    }
    const saved = await save({ title, moduleId, when, description }, editing, {
      create: (id, draft) => eventRepository.save({ id, ...draft }),
      change: (current, changed, requestId) => eventRepository.change(current, { kind: 'patch', fields: changed }, requestId),
    });
    if (saved) onSaved(saved);
  }

  function report(found: EventProblem) {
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

  const fieldProps = (field: EventField) => ({ id: fieldIds[field], validationBehavior: 'aria' as const,
    isInvalid: problem?.field === field, errorMessage: problem?.field === field ? eventProblemText(problem) : undefined });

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
