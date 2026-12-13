// Live task details with edit and shared task actions: on their own in a web dialog or app bottom sheet, or as a body
// and footer that the calendar's day view shows in place of the day.
import { useEffect, useRef } from 'react';
import { Bin } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import type { ModuleRecord } from '../../academic/domain/academicRecords';
import type { EditableTask } from '../data-access/taskRepository';
import { taskDetailValues } from '../taskDetails';
import { useTaskDetails } from '../useTaskList';
import { TaskStatusChips, type TaskAction } from './TaskActionMenu';
import styles from './TaskDetails.module.css';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';

type TaskDetailsFooterProps = {
  taskId: string;
  busy: boolean;
  onClose(): void;
  onAction(task: EditableTask, action: TaskAction): void;
};
type TaskDetailsBodyProps = {
  taskId: string;
  modules: ModuleRecord[];
  busy: boolean;
  failure: { retry(): void } | null;
  onBack?(): void;
  onAction(task: EditableTask, action: TaskAction): void;
};
type TaskDetailsProps = TaskDetailsFooterProps & Omit<TaskDetailsBodyProps, 'onBack'> & { presentation: Presentation };

export function TaskDetails({ presentation, ...props }: TaskDetailsProps) {
  return <DialogOrSheet presentation={presentation} title="Task details" size="large" showCloseButton={false} isOpen
    onOpenChange={open => { if (!open) props.onClose(); }} footer={<TaskDetailsFooter {...props} />}><TaskDetailsBody {...props} /></DialogOrSheet>;
}

export function TaskDetailsBody({ taskId, modules, busy, failure, onBack, onAction }: TaskDetailsBodyProps) {
  const academicText = useAcademicTerminology();
  const { query, retry } = useTaskDetails(taskId);
  const content = useRef<HTMLDivElement>(null);
  const wasBusy = useRef(false);
  // Disabling actions during a save can leave focus on the document body.
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) content.current?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const task = query.status === 'loaded' ? query.value : null;
  const live = task && !task.deleted ? task : null;
  const values = live ? taskDetailValues(live.record, modules.find(module => module.id === live.record.moduleId),
    Intl.DateTimeFormat().resolvedOptions().timeZone, academicText('Module')) : null;

  return <>
    {onBack && <Button variant="plain" onPress={onBack}>Back to day</Button>}
    {query.status === 'loading' && <p role="status">Loading task…</p>}
    {query.status === 'failed' && <InlineNotice tone="error" action={<Button variant="plain" onPress={retry}>Retry</Button>}>Couldn’t load this task on this device.</InlineNotice>}
    {query.status === 'loaded' && !live && <InlineNotice tone="info" announcement="polite">{task?.deleted ? 'This task was deleted.' : 'This task is no longer available.'}</InlineNotice>}
    {live && values && <div ref={content} className={styles.details} tabIndex={-1} aria-busy={busy}>
      <dl className={styles.fields}>
        <div><dt>Title</dt><dd>{values.title}</dd></div>
        <div><dt>{academicText('Module')}</dt><dd>{values.module}</dd></div>
        <div><dt>Type</dt><dd>{values.type}</dd></div>
        <div><dt>Deadline</dt><dd>{values.deadline}</dd></div>
        <div><dt>Status</dt><dd>
          <TaskStatusChips status={live.record.status} isDisabled={busy} onAction={action => onAction(live, action)} />
        </dd></div>
      </dl>
    </div>}
    {failure && <InlineNotice tone="error" announcement="assertive" action={<Button variant="plain" onPress={failure.retry} isDisabled={busy}>Retry</Button>}>Couldn’t save this task. Your saved data is kept.</InlineNotice>}
  </>;
}

export function TaskDetailsFooter({ taskId, busy, onClose, onAction }: TaskDetailsFooterProps) {
  const { query } = useTaskDetails(taskId);
  const live = query.status === 'loaded' && query.value && !query.value.deleted ? query.value : null;
  return <div className={styles.footer}>
    {live && <Button variant="plain" color="var(--error)" icon={<Bin />} isDisabled={busy}
      onPress={() => onAction(live, 'delete')}>Delete</Button>}
    <div className={styles.footerEnd}>
      {live && <Button variant="plain" isDisabled={busy} onPress={() => onAction(live, 'edit')}>Edit</Button>}
      <Button onPress={onClose}>Close</Button>
    </div>
  </div>;
}
