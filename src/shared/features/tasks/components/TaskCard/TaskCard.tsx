// Two-row task card with a module strip, deadline and status actions for the kanban.
import { useId, type ComponentType, type CSSProperties } from 'react';
import { Button as AriaButton, VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleAlert, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { TaskActionMenu, type TaskAction } from '../TaskActionMenu';
import { StatusBadge, type StatusTone } from '../../../../components/StatusBadge/StatusBadge';
import { deadlineDisplay, type DeadlineState } from '../../deadlineDisplay';
import type { Deadline, TaskStatus } from '../../domain/task';
import styles from './TaskCard.module.css';

export type TaskCardAction = TaskAction;

type TaskCardProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  timeOnly?: boolean;
  onAction(action: TaskCardAction): void;
  onOpen?(): void;
  isDisabled?: boolean;
};

const stateTones: Record<DeadlineState, StatusTone> = { upcoming: 'neutral', soon: 'warning', overdue: 'error', done: 'success' };
const stateIcons: Record<DeadlineState, ComponentType<IconProps>> = {
  upcoming: Calendar, soon: Clock, overdue: CircleAlert, done: CircleCheck,
};

export function TaskCard({ title, moduleLabel, moduleColour, typeLabel, status, deadline, timeOnly, onAction, onOpen, isDisabled }: TaskCardProps) {
  const titleId = useId();
  const shown = deadlineDisplay(deadline, status, {
    now: new Date(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, timeOnly,
  });
  const StateIcon = shown ? stateIcons[shown.state] : null;
  const menu = <TaskActionMenu title={title} status={status} onAction={onAction} isDisabled={isDisabled} />;
  const badge = shown && <span className={styles.deadline}>
    <StatusBadge tone={stateTones[shown.state]} icon={StateIcon && <StateIcon size={16} />}>
      <VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
    </StatusBadge>
  </span>;

  return <article className={styles.card} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <div className={styles.row}>
      {onOpen ? <AriaButton id={titleId} className={`${styles.title} ${styles.open}`} aria-label={`Open ${title}`}
        aria-haspopup="dialog" onPress={onOpen} isDisabled={isDisabled}>{title}</AriaButton>
        : <p id={titleId} className={styles.title}>{title}</p>}
      {menu}
    </div>
    <div className={styles.row}>
      <span className={styles.meta}>{moduleLabel} · {typeLabel}</span>
      {badge}
    </div>
  </article>;
}
