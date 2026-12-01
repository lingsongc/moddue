import { useRef, useState, type FormEvent } from 'react';
import { Time } from '@internationalized/date';
import type { DateValue, TimeValue } from 'react-aria-components';
import { TextField } from '../../../components/Fields/TextField';
import { Selector } from '../../../components/Fields/Selector';
import { DatePicker } from '../../../components/Fields/DatePicker';
import { TimePicker } from '../../../components/Fields/TimePicker';
import { Switch } from '../../../components/Switch/Switch';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import styles from './AddTaskPage.module.css';
import { AddTaskDialog } from '../components/AddTaskDialog';
import { Button } from '../../../components/Button/Button';

type AddTaskPageProps = { formId: string; desktop?: boolean; onClose(): void };

const moduleOptions = [{ id: 'general', label: 'General' }];
const typeOptions = [
  { id: 'assignment', label: 'Assignment' },
  { id: 'tutorial', label: 'Tutorial' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'exam', label: 'Exam' },
  { id: 'administrative', label: 'Administrative' },
];

export function AddTaskPage({ formId, desktop = false, onClose }: AddTaskPageProps) {
  const [title, setTitle] = useState('');
  const [module, setModule] = useState<string | number | null>('general');
  const [taskType, setTaskType] = useState<string | number | null>('assignment');
  const [hasDeadline, setHasDeadline] = useState(true);
  const [date, setDate] = useState<DateValue | null>(null);
  const [time, setTime] = useState<TimeValue | null>(() => new Time(23, 59));
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const invalidTitle = submitted && !title.trim();
  const invalidDate = submitted && hasDeadline && !date;
  const invalidTime = submitted && hasDeadline && !time;

  function acceptTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setNotice('');
    if (!title.trim()) {
      form.current?.querySelector<HTMLInputElement>('input[name="title"]')?.focus();
      return;
    }
    if (hasDeadline && !date) {
      form.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
      return;
    }
    if (hasDeadline && !time) {
      form.current?.querySelector<HTMLElement>('#task-deadline-time [role="spinbutton"]')?.focus();
      return;
    }
    // This branch implements the page UI; acceptance must not imply a saved task.
    setNotice('Saving tasks is not available yet. Your draft is still here.');
  }

  const fields = (
    <form ref={form} id={formId} className={styles.form} aria-label="Create task" onSubmit={acceptTask} noValidate
      onChange={() => setNotice('')}>
      <TextField label="Title" name="title" placeholder="Task title" value={title} onChange={setTitle}
        validationBehavior="aria" isInvalid={invalidTitle} errorMessage="Enter a task title." />

      <div className={styles.pairedFields}>
        <Selector label="Module" name="module" options={moduleOptions} selectedKey={module} onSelectionChange={setModule} />
        <Selector label="Type" name="type" options={typeOptions} selectedKey={taskType} onSelectionChange={setTaskType} />
      </div>

      <section className={styles.section} aria-labelledby="task-deadline-heading">
        <div className={styles.sectionHeading}>
          <h2 id="task-deadline-heading">Deadline <span className={styles.optional}>(Optional)</span></h2>
          <Switch isSelected={hasDeadline} onChange={selected => { setHasDeadline(selected); setNotice(''); }}>
            <span className={styles.srOnly}>Set a deadline</span>
          </Switch>
        </div>
        {hasDeadline && <div className={styles.pairedFields}>
          <DatePicker label="Date" value={date} onChange={setDate} validationBehavior="aria"
            isInvalid={invalidDate} errorMessage="Choose a deadline date." />
          <TimePicker id="task-deadline-time" label="Time" value={time} onChange={setTime}
            validationBehavior="aria" isInvalid={invalidTime} errorMessage="Enter a deadline time." />
        </div>}
      </section>

      {notice && <InlineNotice announcement="polite">{notice}</InlineNotice>}
      {!desktop && <div className={styles.actions}>
        <Button type="submit" className={styles.submit}>Add task</Button>
      </div>}
    </form>
  );

  // Keep draft state in this mounted owner when switching between page and dialog.
  return desktop ? <AddTaskDialog formId={formId} onClose={onClose}>{fields}</AddTaskDialog> : fields;
}
