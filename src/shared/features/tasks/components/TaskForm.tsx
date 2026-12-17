// Task fields for capture and editing, with local saves and stable retries. Each view supplies its submit control.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { fromDate, getLocalTimeZone, parseTime, toCalendarDate, toTime, type CalendarDate } from '@internationalized/date';
import { VisuallyHidden, type DateValue, type TimeValue } from 'react-aria-components';
import { timeToClock } from '../../../time/clockTime';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { FieldPair } from '../../../components/Fields/FieldPair';
import { hasUnfinishedParts } from '../../../components/Fields/unfinishedParts';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { EntryDescription, EntryModule, EntryTitle, EntryType, type EntryFieldsState, type EntryTypeState } from '../../entries/components/EntryFields';
import styles from '../../entries/components/EntryForm.module.css';
import { useEntrySave } from '../../entries/useEntrySave';
import { taskRepository } from '../data-access/taskStore';
import type { EditableTask, NewTask } from '../data-access/taskRepository';
import type { EntryKind } from '../../entries/taskActions';
import { ExamTimeFields } from './ExamTimeFields';
import { defaultExamEnd, examTimesError } from '../domain/examTimes';
import { clockChangeErrors, createDeadline, defaultDeadlineTime, DeadlineTimeError, earliestYear, type TaskRecord } from '../domain/task';

type TaskFormProps = { id?: string; fields: EntryFieldsState; typeField: EntryTypeState; onKindChange?(kind: EntryKind): void; editing?: EditableTask; initialDate?: CalendarDate; onSaved(task: TaskRecord): void; onSavingChange?(saving: boolean): void; children?: ReactNode };

const defaultTime = parseTime(defaultDeadlineTime);
const dateErrors = {
  incomplete: 'Finish the deadline date.',
  required: 'Choose a deadline date.',
  invalid: `Enter a date from ${earliestYear} onwards.`,
};
const examDateErrors = { ...dateErrors, incomplete: 'Finish the date.', required: 'Choose a date.' };
const examTimeErrors = { incomplete: 'Finish the time.', required: 'Enter a time.', ...clockChangeErrors };
const timeErrors = { incomplete: 'Finish the deadline time.', required: 'Enter a deadline time.', ...clockChangeErrors };

export function TaskForm({ id: formId, fields, typeField, onKindChange, editing, initialDate, onSaved, onSavingChange, children }: TaskFormProps) {
  const savedDeadline = editing?.record.deadline ?? null;
  const initialDeadline = savedDeadline ? fromDate(new Date(savedDeadline.instant), getLocalTimeZone()) : null;
  const [hasDeadline, setHasDeadline] = useState(editing ? initialDeadline !== null : true);
  const [date, setDate] = useState<DateValue | null>(initialDeadline ? toCalendarDate(initialDeadline) : editing ? null : initialDate ?? null);
  const [time, setTime] = useState<TimeValue | null>(initialDeadline ? toTime(initialDeadline) : defaultTime);
  // An exam stores its start beside the end; the end is the deadline and follows the start until it is edited.
  const savedStart = editing?.record.start ?? null;
  const initialStart = savedStart ? fromDate(new Date(savedStart.instant), getLocalTimeZone()) : null;
  const wasExam = editing?.record.category === 'exam';
  const [startTime, setStartTime] = useState<TimeValue | null>(initialStart ? toTime(initialStart) : null);
  const [endTime, setEndTime] = useState<TimeValue | null>(wasExam && initialDeadline ? toTime(initialDeadline) : null);
  const endEdited = useRef(endTime !== null);
  const [examProblem, setExamProblem] = useState<{ field: 'start' | 'end'; message: string } | null>(null);
  const isExam = fields.taskType === 'exam';
  const [submitted, setSubmitted] = useState(false);
  const [dateProblem, setDateProblem] = useState<'incomplete' | 'invalid' | null>(null);
  const [timeProblem, setTimeProblem] = useState<keyof typeof timeErrors | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { failure, clearFailure, isSaving, save } = useEntrySave('task', onSavingChange);

  const needsDeadline = isExam || hasDeadline;
  const dateError = dateProblem ?? (submitted && needsDeadline && !date ? 'required' : null);
  const examError = (field: 'start' | 'end', time: TimeValue | null) => examProblem?.field === field ? examProblem.message : submitted && !time ? examTimeErrors.required : null;
  const timeError = timeProblem ?? (submitted && hasDeadline && !isExam && !time ? 'required' : null);

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving()) return;
    setSubmitted(true);
    clearFailure();
    setDateProblem(null);
    setTimeProblem(null);
    setExamProblem(null);
    const { title, moduleId, description } = fields.values();
    if (!title) return focus('input[name="title"]');
    const timeIds = isExam ? ['task-exam-start', 'task-exam-end'] : ['task-deadline-time'];
    if (needsDeadline && hasUnfinishedParts(form.current, 'task-deadline-date')) {
      setDateProblem('incomplete');
      return focus('#task-deadline-date [role="spinbutton"]');
    }
    for (const id of timeIds) {
      if (!needsDeadline || !hasUnfinishedParts(form.current, id)) continue;
      if (isExam) setExamProblem({ field: id === 'task-exam-start' ? 'start' : 'end', message: examTimeErrors.incomplete });
      else setTimeProblem('incomplete');
      return focus(`#${id} [role="spinbutton"]`);
    }
    if (needsDeadline && !date) return focus('#task-deadline-date [role="spinbutton"]');
    if (isExam && !startTime) return focus('#task-exam-start [role="spinbutton"]');
    if (isExam && !endTime) return focus('#task-exam-end [role="spinbutton"]');
    if (!isExam && hasDeadline && !time) return focus('#task-deadline-time [role="spinbutton"]');
    if (isExam && startTime && endTime) {
      const order = examTimesError(timeToClock(startTime), timeToClock(endTime));
      if (order) {
        setExamProblem({ field: 'end', message: order });
        return focus('#task-exam-end [role="spinbutton"]');
      }
    }

    let deadline: NewTask['deadline'] = null;
    let start: NewTask['start'] = null;
    const endOfTask = isExam ? endTime : time;
    if (needsDeadline && date && endOfTask) {
      try {
        // A two-digit year is read as a year in the first century.
        if (date.year < earliestYear) throw new RangeError('Deadline year is too early');
        const sameDay = (moment: typeof initialDeadline) => moment && date.toString() === toCalendarDate(moment).toString();
        const unchanged = sameDay(initialDeadline) && endOfTask.toString() === toTime(initialDeadline!).toString();
        deadline = unchanged ? savedDeadline : createDeadline(date.toString(), timeToClock(endOfTask), getLocalTimeZone());
        if (isExam && startTime) {
          const startUnchanged = sameDay(initialStart) && startTime.toString() === toTime(initialStart!).toString();
          start = startUnchanged ? savedStart : createDeadline(date.toString(), timeToClock(startTime), getLocalTimeZone());
        }
      } catch (error) {
        if (!(error instanceof DeadlineTimeError)) {
          setDateProblem('invalid');
          return focus('#task-deadline-date [role="spinbutton"]');
        }
        if (isExam) setExamProblem({ field: 'end', message: examTimeErrors[error.reason] });
        else setTimeProblem(error.reason);
        return focus(isExam ? '#task-exam-end [role="spinbutton"]' : '#task-deadline-time [role="spinbutton"]');
      }
    }
    const draft = { title, moduleId, category: fields.taskType, status: editing?.record.status ?? 'pending' as const, deadline, start, description };
    const saved = await save(draft, editing, {
      create: (id, task) => taskRepository.save({ id, ...task }),
      change: (current, changed, requestId) => taskRepository.change(current, { kind: 'patch', fields: changed }, requestId),
    });
    if (saved) onSaved(saved);
  }

  // Any edit dismisses the save error. Pickers do not fire native change events, so each field uses this.
  function edited<T>(update: (value: T) => void) {
    return (value: T) => { update(value); clearFailure(); };
  }

  function focus(selector: string) {
    form.current?.querySelector<HTMLElement>(selector)?.focus();
  }

  return (
    <form ref={form} id={formId} className={styles.form} aria-label={editing ? 'Edit task' : 'Create task'} onSubmit={saveTask} noValidate>
      <EntryTitle fields={fields} onEdit={clearFailure} placeholder="Task title" autoFocus={Boolean(editing)}
        error={submitted && !fields.title.trim() ? 'Enter a task title.' : null} />

      <FieldPair kind="compact">
        <EntryModule fields={fields} onEdit={clearFailure} />
        <EntryType {...typeField} fields={fields} kind="task" onKindChange={onKindChange} onEdit={clearFailure} />
      </FieldPair>

      {isExam && <section className={styles.section} aria-labelledby="task-exam-heading">
        <div className={styles.sectionHeading}><h2 id="task-exam-heading">Exam time</h2></div>
        <ExamTimeFields wheelDefault={defaultTime}
          date={{ value: date, error: dateError ? examDateErrors[dateError] : null,
            onChange: edited(value => { setDate(value); setDateProblem(null); setExamProblem(null); }) }}
          start={{ value: startTime, error: examError('start', startTime), onChange: edited(value => {
            setStartTime(value);
            setExamProblem(null);
            if (value && !endEdited.current) setEndTime(parseTime(defaultExamEnd(timeToClock(value))));
          }) }}
          end={{ value: endTime, error: examError('end', endTime), onChange: edited(value => { endEdited.current = true; setEndTime(value); setExamProblem(null); }) }} />
      </section>}

      {!isExam && <section className={styles.section} aria-labelledby="task-deadline-heading">
        <div className={styles.sectionHeading}>
          <h2 id="task-deadline-heading">Deadline <span className={styles.optional}>(Optional)</span></h2>
          <Switch isSelected={hasDeadline} onChange={edited(setHasDeadline)}>
            <VisuallyHidden elementType="span">Set a deadline</VisuallyHidden>
          </Switch>
        </div>
        {hasDeadline && <FieldPair kind="date-time">
          <DatePicker id="task-deadline-date" label="Date" value={date}
            onChange={edited(value => { setDate(value); setDateProblem(null); setTimeProblem(null); })}
            validationBehavior="aria" isInvalid={dateError !== null} errorMessage={dateError ? dateErrors[dateError] : undefined} />
          <TimePicker id="task-deadline-time" label="Time" value={time} wheelDefault={defaultTime}
            onChange={edited(value => { setTime(value); setTimeProblem(null); })}
            validationBehavior="aria" isInvalid={timeError !== null} errorMessage={timeError ? timeErrors[timeError] : undefined} />
        </FieldPair>}
      </section>}

      <EntryDescription fields={fields} onEdit={clearFailure} />

      {failure && <InlineNotice tone="error" announcement="assertive">{failure}</InlineNotice>}
      {children}
    </form>
  );
}
