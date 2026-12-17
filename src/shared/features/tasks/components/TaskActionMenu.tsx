// Task action menu for rows and cards, and the status chips shown in task details.
import { entryMenu } from '../../entries/conflicts';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { taskStatusLabels, type TaskStatus } from '../domain/task';
import { useOngoingStatus } from '../../../shell/devicePreferences';

export type TaskAction = 'edit' | 'delete' | 'review' | { moveTo: TaskStatus };
type TaskActionMenuProps = {
  title: string;
  status: TaskStatus;
  onAction(action: TaskAction): void;
  isDisabled?: boolean;
  hasConflicts?: boolean;
};

export function TaskActionMenu({ title, status, onAction, isDisabled = false, hasConflicts }: TaskActionMenuProps) {
  const ongoing = useOngoingStatus();
  return <ActionMenu {...entryMenu(title, taskActions(status, ongoing), hasConflicts)} triggerStyle="plain" triggerSize="compact" isDisabled={isDisabled}
    onAction={id => onAction(taskAction(id))} />;
}

export function TaskStatusChips({ status, onAction, isDisabled = false }: Pick<TaskActionMenuProps, 'status' | 'onAction' | 'isDisabled'>) {
  const ongoing = useOngoingStatus();
  const shown = shownStatus(status, ongoing);
  return <FilterChips label="Task status" selectionMode="single" disallowEmptySelection isDisabled={isDisabled}
    options={offeredStatuses(ongoing).map(id => ({ id, label: taskStatusLabels[id] }))} selectedKeys={[shown]}
    onSelectionChange={keys => {
      const next = [...keys][0];
      if (next !== shown && (next === 'pending' || next === 'ongoing' || next === 'done')) onAction({ moveTo: next });
    }} />;
}

// While Ongoing is off it isn't offered, and an ongoing task reads as Pending.
function offeredStatuses(ongoing: boolean): TaskStatus[] {
  return (Object.keys(taskStatusLabels) as TaskStatus[]).filter(status => ongoing || status !== 'ongoing');
}

function shownStatus(status: TaskStatus, ongoing: boolean): TaskStatus {
  return !ongoing && status === 'ongoing' ? 'pending' : status;
}

function taskActions(status: TaskStatus, ongoing: boolean) {
  return [
      { id: 'edit', label: 'Edit' },
      ...offeredStatuses(ongoing).filter(value => value !== shownStatus(status, ongoing))
        .map(value => ({ id: value, label: `Move to ${taskStatusLabels[value]}` })),
      { id: 'delete', label: 'Delete', isDestructive: true },
  ];
}

function taskAction(id: string): TaskAction {
  return id === 'edit' || id === 'delete' || id === 'review' ? id : { moveTo: id as TaskStatus };
}
