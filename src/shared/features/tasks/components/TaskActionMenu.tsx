// Task action menu for rows and cards, and the status chips shown in task details.
import { entryMenu } from '../../entries/conflicts';
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { taskStatusLabels, type TaskStatus } from '../domain/task';

export type TaskAction = 'edit' | 'delete' | 'review' | { moveTo: TaskStatus };
type TaskActionMenuProps = {
  title: string;
  status: TaskStatus;
  onAction(action: TaskAction): void;
  isDisabled?: boolean;
  hasConflicts?: boolean;
};

export function TaskActionMenu({ title, status, onAction, isDisabled = false, hasConflicts }: TaskActionMenuProps) {
  return <ActionMenu {...entryMenu(title, taskActions(status), hasConflicts)} triggerStyle="plain" triggerSize="compact" isDisabled={isDisabled}
    onAction={id => onAction(taskAction(id))} />;
}

export function TaskStatusChips({ status, onAction, isDisabled = false }: Pick<TaskActionMenuProps, 'status' | 'onAction' | 'isDisabled'>) {
  return <FilterChips label="Task status" selectionMode="single" disallowEmptySelection isDisabled={isDisabled}
    options={Object.entries(taskStatusLabels).map(([id, label]) => ({ id, label }))} selectedKeys={[status]}
    onSelectionChange={keys => {
      const next = [...keys][0];
      if (next !== status && (next === 'pending' || next === 'ongoing' || next === 'done')) onAction({ moveTo: next });
    }} />;
}

function taskActions(status: TaskStatus) {
  return [
      { id: 'edit', label: 'Edit' },
      ...(Object.keys(taskStatusLabels) as TaskStatus[]).filter(value => value !== status)
        .map(value => ({ id: value, label: `Move to ${taskStatusLabels[value]}` })),
      { id: 'delete', label: 'Delete', isDestructive: true },
  ];
}

function taskAction(id: string): TaskAction {
  return id === 'edit' || id === 'delete' || id === 'review' ? id : { moveTo: id as TaskStatus };
}
