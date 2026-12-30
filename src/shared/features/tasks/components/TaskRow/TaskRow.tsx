// Task row with its deadline, explicit status and available actions.
import { EntryRow } from '../../../entries/components/EntryRow/EntryRow';
import { DeadlineBadge } from '../DeadlineBadge';
import { TaskActionMenu, type TaskAction } from '../TaskActionMenu';
import type { Deadline, TaskStatus } from '../../domain/task';

type TaskRowProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  start?: Deadline | null;
  now: Date;
  onAction(action: TaskAction): void;
  onOpen?(): void;
  hasConflicts?: boolean;
};

export function TaskRow({ title, moduleLabel, typeLabel, status, deadline, start, now, onAction, hasConflicts, ...row }: TaskRowProps) {
  return <EntryRow {...row} title={title} moduleLabel={moduleLabel} typeLabel={typeLabel}
    status={status === 'pending' ? 'Pending' : status === 'ongoing' ? 'Ongoing' : 'Done'}
    badge={deadline ? <DeadlineBadge deadline={deadline} start={start} status={status} now={now} format="compact" appearance="plain" /> : 'No deadline'}
    menu={<TaskActionMenu title={title} status={status} onAction={onAction} hasConflicts={hasConflicts} />} />;
}
