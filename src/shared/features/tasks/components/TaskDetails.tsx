// Live task details in a web dialog or app bottom sheet, with edit and shared task actions.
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
import formStyles from './TaskFormPresentation.module.css';
import { useAcademicTerminology } from '../../handbooks/schools';

type TaskDetailsProps = {
  taskId: string;
  modules: ModuleRecord[];
  presentation: Presentation;
  busy: boolean;
  failure: { retry(): void } | null;
  onClose(): void;
  onAction(task: EditableTask, action: TaskAction): void;
};

export function TaskDetails({ taskId, modules, presentation, busy, failure, onClose, onAction }: TaskDetailsProps) {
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

  return <DialogOrSheet presentation={presentation} title="Task details" size="large" showCloseButton={false} isOpen onOpenChange={open => { if (!open) onClose(); }}
    footer={<div className={styles.footer}>
      {live && <Button variant="plain" color="var(--error)" icon={<Bin />} isDisabled={busy}
        onPress={() => onAction(live, 'delete')}>Delete</Button>}
      <div className={styles.footerEnd}><Button variant="plain" onPress={onClose}>Cancel</Button>
        {live && <Button className={formStyles.primaryAction} isDisabled={busy} onPress={() => onAction(live, 'edit')}>Edit</Button>}</div>
    </div>}>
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
  </DialogOrSheet>;
}
