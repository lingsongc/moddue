// Add task form: checks the title and deadline, then saves on this device with retries that never duplicate a task.
import { useRef, useState, type FormEvent } from 'react';
import { getLocalTimeZone, parseTime } from '@internationalized/date';
import type { DateValue, TimeValue } from 'react-aria-components';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { Button } from '../../../components/Button/Button';
import { AddTaskDialog } from '../components/AddTaskDialog';
import { taskRepository } from '../data-access/taskStore';
import type { NewTask } from '../data-access/taskRepository';
import { createDeadline, defaultDeadlineTime, DeadlineTimeError, taskCategories, type TaskRecord } from '../domain/task';
import styles from './AddTaskPage.module.css';

type AddTaskPageProps = {
  formId: string; desktop?: boolean; isOpen: boolean;
  onClose(): void; onExited(): void; onSaved(task: TaskRecord): void;
};

const generalModule = 'general';
const moduleOptions = [{ id: generalModule, label: 'General' }];
const defaultTime = parseTime(defaultDeadlineTime);
const typeOptions = taskCategories.map(category => ({ id: category.id, label: category.label }));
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

export function AddTaskPage({ formId, desktop = false, isOpen, onClose, onExited, onSaved }: AddTaskPageProps) {
  const [title, setTitle] = useState('');
  const [module, setModule] = useState<string | number | null>(generalModule);
  const [taskType, setTaskType] = useState<string | number | null>('assignment');
  const [hasDeadline, setHasDeadline] = useState(true);
  const [date, setDate] = useState<DateValue | null>(null);
  const [time, setTime] = useState<TimeValue | null>(defaultTime);
  const [submitted, setSubmitted] = useState(false);
  const [dateInvalid, setDateInvalid] = useState(false);
  const [timeProblem, setTimeProblem] = useState<keyof typeof timeErrors | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const savingRef = useRef(false);
  // Each distinct draft keeps one task ID for this form, so retrying after an unclear failure
  // never creates a duplicate, even when an edit was undone in between.
  const attemptIds = useRef(new Map<string, string>());
  const invalidTitle = submitted && !title.trim();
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
        deadline = createDeadline(date.toString(), formatTime(time), getLocalTimeZone());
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
    setSaving(true);
    try {
      const saved = await taskRepository.save({ id, ...draft });
      onSaved(saved);
    } catch {
      setFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // Any edit dismisses the save error. Pickers do not fire native change events, so each field uses this.
  function edited<T>(update: (value: T) => void) {
    return (value: T) => { update(value); setFailed(false); };
  }

  function focus(selector: string) {
    form.current?.querySelector<HTMLElement>(selector)?.focus();
  }

  const fields = (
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
            <span className={styles.srOnly}>Set a deadline</span>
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
      {!desktop && <div className={styles.actions}>
        <Button type="submit" expandTouchTarget isPending={saving}>Add task</Button>
      </div>}
    </form>
  );
  return desktop
    ? <AddTaskDialog formId={formId} isOpen={isOpen} saving={saving} onClose={onClose} onExited={onExited}>{fields}</AddTaskDialog>
    : fields;
}

function formatTime(time: TimeValue) {
  return `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;
}
