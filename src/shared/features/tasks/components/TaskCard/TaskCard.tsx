// Two-row task card: module strip, a one-line title with its action menu, then "module · type" with the deadline badge.
import { useId, type ComponentType, type CSSProperties } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleAlert, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { ActionMenu } from '../../../../components/ActionMenu/ActionMenu';
import { StatusBadge, type StatusTone } from '../../../../components/StatusBadge/StatusBadge';
import { deadlineDisplay, type DeadlineState } from '../../deadlineDisplay';
import type { Deadline, TaskStatus } from '../../domain/task';
import styles from './TaskCard.module.css';

export type TaskCardAction = 'edit' | 'delete' | { moveTo: TaskStatus };

type TaskCardProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  timeOnly?: boolean;
  onAction(action: TaskCardAction): void;
};

const statusLabels: Record<TaskStatus, string> = { pending: 'Pending', ongoing: 'Ongoing', done: 'Done' };
const stateTones: Record<DeadlineState, StatusTone> = { upcoming: 'neutral', soon: 'warning', overdue: 'error', done: 'success' };
const stateIcons: Record<DeadlineState, ComponentType<IconProps>> = {
  upcoming: Calendar, soon: Clock, overdue: CircleAlert, done: CircleCheck,
};

export function TaskCard({ title, moduleLabel, moduleColour, typeLabel, status, deadline, timeOnly, onAction }: TaskCardProps) {
  const titleId = useId();
  const shown = deadlineDisplay(deadline, status, {
    now: new Date(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, timeOnly,
  });
  const StateIcon = shown ? stateIcons[shown.state] : null;
  const moves = (Object.keys(statusLabels) as TaskStatus[]).filter(other => other !== status);

  return <article className={styles.card} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <div className={styles.row}>
      <p id={titleId} className={styles.title}>{title}</p>
      <ActionMenu triggerLabel={`Actions for ${title}`} triggerStyle="plain" triggerSize="compact" items={[
        { id: 'edit', label: 'Edit' },
        ...moves.map(other => ({ id: other, label: `Move to ${statusLabels[other]}` })),
        { id: 'delete', label: 'Delete', isDestructive: true },
      ]} onAction={id => onAction(id === 'edit' || id === 'delete' ? id : { moveTo: id as TaskStatus })} />
    </div>
    <div className={styles.row}>
      <span className={styles.meta}>{moduleLabel} · {typeLabel}</span>
      {shown && <span className={styles.deadline}>
        <StatusBadge tone={stateTones[shown.state]} icon={StateIcon && <StateIcon size={16} />}>
          <VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
        </StatusBadge>
      </span>}
    </div>
  </article>;
}
