// Add task form shared by both views: checks the title and deadline, then saves on this device with retries that never
// duplicate a task. Each view adds its own submit control, inside the form or linked to it by id.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getLocalTimeZone, parseTime } from '@internationalized/date';
import { VisuallyHidden, type DateValue, type TimeValue } from 'react-aria-components';
import { timeToClock } from '../../../time/clockTime';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import { taskRepository } from '../data-access/taskStore';
import type { NewTask } from '../data-access/taskRepository';
import { createDeadline, defaultDeadlineTime, DeadlineTimeError, taskCategoriesFor, type TaskRecord } from '../domain/task';
import styles from './TaskForm.module.css';

type TaskFormProps = { id?: string; onSaved(task: TaskRecord): void; onSavingChange?(saving: boolean): void; children?: ReactNode };

const generalModule = 'general';
const moduleOptions = [{ id: generalModule, label: 'General' }];
const defaultTime = parseTime(defaultDeadlineTime);
const saveError = 'Couldn’t save on this device. Your task is still here. Check available storage and try again.';
const earliestYear = 2000;
const dateErrors = {
  required: 'Choose a deadline date.',
  invalid: `Enter a date from ${earliestYear} onwards.`,
};
const timeErrors = {
  required: 'Enter a deadline time.',
  nonexistent: 'This time is skipped by a clock change. Choose another time.',
  ambiguous: 'This time happens twice because of a clock change. Choose another time.',
};

export function TaskForm({ id: formId, onSaved, onSavingChange, children }: TaskFormProps) {
  const [title, setTitle] = useState('');
  const [module, setModule] = useState<string | number | null>(generalModule);
  const [taskType, setTaskType] = useState<string | number | null>('assignment');
  const [typeOptions, setTypeOptions] = useState(() => taskCategoriesFor(null));
  const [hasDeadline, setHasDeadline] = useState(true);
  const [date, setDate] = useState<DateValue | null>(null);
  const [time, setTime] = useState<TimeValue | null>(defaultTime);
  const [submitted, setSubmitted] = useState(false);
  const [dateInvalid, setDateInvalid] = useState(false);
  const [timeProblem, setTimeProblem] = useState<keyof typeof timeErrors | null>(null);
  const [failed, setFailed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const savingRef = useRef(false);
  // Each distinct draft keeps one task ID for this form, so retrying after an unclear failure
  // never creates a duplicate, even when an edit was undone in between.
  const attemptIds = useRef(new Map<string, string>());
  const invalidTitle = submitted && !title.trim();

  // The open Handbook's education level decides which types are offered; a type it doesn't offer falls back to the first.
  useEffect(() => {
    let active = true;
    academicRepository.currentHandbook().then(current => {
      if (!active) return;
      const offered = taskCategoriesFor(current?.handbook.educationLevel ?? null);
      setTypeOptions(offered);
      setTaskType(type => offered.some(category => category.id === type) ? type : offered[0].id);
    }, () => {});
    return () => { active = false; };
  }, []);
  const dateError = submitted && hasDeadline && !date ? 'required' : dateInvalid ? 'invalid' : null;
  const timeError = submitted && hasDeadline && !time ? 'required' : timeProblem;

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    setSubmitted(true);
    setFailed(false);
    setDateInvalid(false);
    setTimeProblem(null);
    if (!title.trim()) return focus('input[name="title"]');
    if (hasDeadline && !date) return focus('#task-deadline-date [role="spinbutton"]');
    if (hasDeadline && !time) return focus('#task-deadline-time [role="spinbutton"]');

    let deadline: NewTask['deadline'] = null;
    if (hasDeadline && date && time) {
      try {
        // A two-digit year is read as a year in the first century.
        if (date.year < earliestYear) throw new RangeError('Deadline year is too early');
        deadline = createDeadline(date.toString(), timeToClock(time), getLocalTimeZone());
      } catch (error) {
        if (!(error instanceof DeadlineTimeError)) {
          setDateInvalid(true);
          return focus('#task-deadline-date [role="spinbutton"]');
        }
        setTimeProblem(error.reason);
        return focus('#task-deadline-time [role="spinbutton"]');
      }
    }
    const draft = { title: title.trim(), moduleId: module === generalModule ? null : String(module),
      category: String(taskType), status: 'pending' as const, deadline };
    const draftKey = JSON.stringify(draft);
    let id = attemptIds.current.get(draftKey);
    if (!id) {
      id = crypto.randomUUID();
      attemptIds.current.set(draftKey, id);
    }

    savingRef.current = true;
    onSavingChange?.(true);
    try {
      const saved = await taskRepository.save({ id, ...draft });
      onSaved(saved);
    } catch {
      setFailed(true);
    } finally {
      savingRef.current = false;
      onSavingChange?.(false);
    }
  }

  // Any edit dismisses the save error. Pickers do not fire native change events, so each field uses this.
  function edited<T>(update: (value: T) => void) {
    return (value: T) => { update(value); setFailed(false); };
  }

  function focus(selector: string) {
    form.current?.querySelector<HTMLElement>(selector)?.focus();
  }

  return (
    <form ref={form} id={formId} className={styles.form} aria-label="Create task" onSubmit={saveTask} noValidate>
      <TextField label="Title" name="title" placeholder="Task title" value={title} onChange={edited(setTitle)}
        validationBehavior="aria" isInvalid={invalidTitle} errorMessage="Enter a task title." />

      <div className={styles.pairedFields}>
        <Selector label="Module" name="module" options={moduleOptions} selectedKey={module} onSelectionChange={edited(setModule)} />
        <Selector label="Type" name="type" options={typeOptions} selectedKey={taskType} onSelectionChange={edited(setTaskType)} />
      </div>

      <section className={styles.section} aria-labelledby="task-deadline-heading">
        <div className={styles.sectionHeading}>
          <h2 id="task-deadline-heading">Deadline <span className={styles.optional}>(Optional)</span></h2>
          <Switch isSelected={hasDeadline} onChange={edited(setHasDeadline)}>
            <VisuallyHidden elementType="span">Set a deadline</VisuallyHidden>
          </Switch>
        </div>
        {hasDeadline && <div className={styles.pairedFields}>
          <DatePicker id="task-deadline-date" label="Date" value={date}
            onChange={edited(value => { setDate(value); setDateInvalid(false); setTimeProblem(null); })}
            validationBehavior="aria" isInvalid={dateError !== null} errorMessage={dateError ? dateErrors[dateError] : undefined} />
          <TimePicker id="task-deadline-time" label="Time" value={time} wheelDefault={defaultTime}
            onChange={edited(value => { setTime(value); setTimeProblem(null); })}
            validationBehavior="aria" isInvalid={timeError !== null} errorMessage={timeError ? timeErrors[timeError] : undefined} />
        </div>}
      </section>

      {failed && <InlineNotice tone="error" announcement="assertive">{saveError}</InlineNotice>}
      {children}
    </form>
  );
}
