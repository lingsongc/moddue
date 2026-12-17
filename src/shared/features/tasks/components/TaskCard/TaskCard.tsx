// Task card with its deadline badge and status actions.
import { EntryCard } from '../../../entries/components/EntryCard/EntryCard';
import { DeadlineBadge } from '../DeadlineBadge';
import { TaskActionMenu, type TaskAction } from '../TaskActionMenu';
import type { DeadlineFormat } from '../../deadlineDisplay';
import type { Deadline, TaskStatus } from '../../domain/task';

type TaskCardProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  start?: Deadline | null;
  deadlineFormat?: DeadlineFormat;
  now: Date;
  onAction(action: TaskAction): void;
  onOpen?(): void;
  isDisabled?: boolean;
  hasConflicts?: boolean;
};

export function TaskCard({ title, moduleLabel, typeLabel, status, deadline, start, deadlineFormat, now, onAction, isDisabled, hasConflicts, ...card }: TaskCardProps) {
  return <EntryCard {...card} title={title} meta={`${moduleLabel} · ${typeLabel}`} isDisabled={isDisabled}
    badge={deadline && <DeadlineBadge deadline={deadline} start={start} status={status} now={now} format={deadlineFormat} />}
    menu={<TaskActionMenu title={title} status={status} onAction={onAction} hasConflicts={hasConflicts} isDisabled={isDisabled} />} />;
}
