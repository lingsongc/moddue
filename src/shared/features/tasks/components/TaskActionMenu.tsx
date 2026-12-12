// Shared task actions for rows, cards and details, using the task's displayed status.
import { ActionMenu } from '../../../components/ActionMenu/ActionMenu';
import { FilterChips } from '../../../components/FilterChips/FilterChips';
import { taskStatusLabels, type TaskStatus } from '../domain/task';

export type TaskAction = 'edit' | 'delete' | { moveTo: TaskStatus };
type TaskActionMenuProps = {
  title: string;
  status: TaskStatus;
  onAction(action: TaskAction): void;
  includeEdit?: boolean;
  isDisabled?: boolean;
};

export function TaskActionMenu({ title, status, onAction, includeEdit = true, isDisabled = false }: TaskActionMenuProps) {
  return <ActionMenu triggerLabel={`Actions for ${title}`} triggerStyle="plain" triggerSize="compact" isDisabled={isDisabled}
    items={taskActions(status, includeEdit)} onAction={id => onAction(taskAction(id))} />;
}

export function TaskStatusChips({ status, onAction, isDisabled = false }: Pick<TaskActionMenuProps, 'status' | 'onAction' | 'isDisabled'>) {
  return <FilterChips label="Task status" selectionMode="single" disallowEmptySelection isDisabled={isDisabled}
    options={Object.entries(taskStatusLabels).map(([id, label]) => ({ id, label }))} selectedKeys={[status]}
    onSelectionChange={keys => {
      const next = [...keys][0];
      if (next !== status && (next === 'pending' || next === 'ongoing' || next === 'done')) onAction({ moveTo: next });
    }} />;
}

function taskActions(status: TaskStatus, includeEdit: boolean) {
  return [
      ...(includeEdit ? [{ id: 'edit', label: 'Edit' }] : []),
      ...(Object.keys(taskStatusLabels) as TaskStatus[]).filter(value => value !== status)
        .map(value => ({ id: value, label: `Move to ${taskStatusLabels[value]}` })),
      { id: 'delete', label: 'Delete', isDestructive: true },
  ];
}

function taskAction(id: string): TaskAction {
  return id === 'edit' || id === 'delete' ? id : { moveTo: id as TaskStatus };
}
