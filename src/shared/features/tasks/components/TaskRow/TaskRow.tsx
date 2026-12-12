// Unboxed task row for lists, with a module marker, deadline and accessible status actions.
import { useId, type CSSProperties, type ComponentType } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleAlert, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { ActionMenu } from '../../../../components/ActionMenu/ActionMenu';
import { StatusBadge, type StatusTone } from '../../../../components/StatusBadge/StatusBadge';
import { deadlineDisplay, type DeadlineState } from '../../deadlineDisplay';
import type { Deadline, TaskStatus } from '../../domain/task';
import type { TaskCardAction } from '../TaskCard/TaskCard';
import styles from './TaskRow.module.css';

type TaskRowProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  onAction(action: TaskCardAction): void;
};

const statusLabels: Record<TaskStatus, string> = { pending: 'Pending', ongoing: 'Ongoing', done: 'Done' };
const tones: Record<DeadlineState, StatusTone> = { upcoming: 'neutral', soon: 'warning', overdue: 'error', done: 'success' };
const icons: Record<DeadlineState, ComponentType<IconProps>> = {
  upcoming: Calendar, soon: Clock, overdue: CircleAlert, done: CircleCheck,
};

export function TaskRow({ title, moduleLabel, moduleColour, typeLabel, status, deadline, onAction }: TaskRowProps) {
  const titleId = useId();
  const shown = deadlineDisplay(deadline, status, { now: new Date(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const StateIcon = shown ? icons[shown.state] : null;
  const moves = (Object.keys(statusLabels) as TaskStatus[]).filter(other => other !== status);

  return <article className={styles.row} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <span className={styles.marker} aria-hidden="true" />
    <div className={styles.summary}>
      <p id={titleId} className={styles.title}>{title}</p>
      <span className={styles.meta}>{moduleLabel} · {typeLabel}</span>
    </div>
    <div className={styles.controls}>
      {shown && <StatusBadge tone={tones[shown.state]} icon={StateIcon && <StateIcon size={16} />}>
        <VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
      </StatusBadge>}
      <ActionMenu triggerLabel={`Actions for ${title}`} triggerStyle="plain" triggerSize="compact" items={[
        { id: 'edit', label: 'Edit' },
        ...moves.map(other => ({ id: other, label: `Move to ${statusLabels[other]}` })),
        { id: 'delete', label: 'Delete', isDestructive: true },
      ]} onAction={id => onAction(id === 'edit' || id === 'delete' ? id : { moveTo: id as TaskStatus })} />
    </div>
  </article>;
}
