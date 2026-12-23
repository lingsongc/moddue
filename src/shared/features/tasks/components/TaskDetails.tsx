// Live task details with edit and shared task actions: on their own in a web dialog or app bottom sheet, or as a body
// and footer that the calendar's day view shows in place of the day.
import { DialogOrSheet } from '../../../components/Dialog/DialogOrSheet';
import { DetailsDescription, DetailsFooter, DetailsFrame, liveItem, type DetailsBodyProps, type DetailsFooterProps } from '../../entries/components/EntryDetailsParts';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { taskDetailValues } from '../taskDetails';
import { useTaskDetails } from '../../entries/useTaskList';
import { TaskStatusChips } from './TaskActionMenu';
import { LinkedFiles } from '../../files/components/LinkedFiles';

type TaskDetailsBodyProps = DetailsBodyProps & { taskId: string };
type TaskDetailsFooterProps = DetailsFooterProps & { taskId: string };
type TaskDetailsProps = TaskDetailsFooterProps & Omit<TaskDetailsBodyProps, 'onBack'>;

export function TaskDetails(props: TaskDetailsProps) {
  return <DialogOrSheet presentation={props.presentation} title="Task details" size="large" contentPadding="vertical" isOpen
    onOpenChange={open => { if (!open) props.onClose(); }} footer={<TaskDetailsFooter {...props} />}><TaskDetailsBody {...props} /></DialogOrSheet>;
}

export function TaskDetailsBody({ taskId, modules, presentation, busy, failure, onBack, onAction }: TaskDetailsBodyProps) {
  const academicText = useAcademicTerminology();
  const details = useTaskDetails(taskId);
  return <DetailsFrame kind="task" details={details} busy={busy} failure={failure} onBack={onBack}
    onReview={item => onAction({ kind: 'task', item }, 'review')}
    after={live => <LinkedFiles source={{ type: 'task', id: live.record.id }} moduleId={live.record.moduleId} presentation={presentation} isDisabled={busy} />}>{live => {
    const values = taskDetailValues(live.record, modules.find(module => module.id === live.record.moduleId),
      Intl.DateTimeFormat().resolvedOptions().timeZone, academicText('Module'));
    return <>
      <div><dt>Title</dt><dd>{values.title}</dd></div>
      <div><dt>{academicText('Module')}</dt><dd>{values.module}</dd></div>
      <div><dt>Type</dt><dd>{values.type}</dd></div>
      <div><dt>{values.deadlineLabel}</dt><dd>{values.deadline}</dd></div>
      <div><dt>Status</dt><dd>
        <TaskStatusChips status={live.record.status} isDisabled={busy} onAction={action => onAction({ kind: 'task', item: live }, action)} />
      </dd></div>
      <DetailsDescription text={values.description} />
    </>;
  }}</DetailsFrame>;
}

export function TaskDetailsFooter({ taskId, ...props }: TaskDetailsFooterProps) {
  const live = liveItem(useTaskDetails(taskId).query);
  return <DetailsFooter {...props} entry={live && { kind: 'task', item: live }} />;
}
