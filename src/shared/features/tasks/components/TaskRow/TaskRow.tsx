// Unboxed task row for lists, with a module marker, deadline and accessible status actions.
import { useId, useRef, type CSSProperties, type ComponentType } from 'react';
import { Button as AriaButton, VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleAlert, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { TaskActionMenu } from '../TaskActionMenu';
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
  onOpen?(trigger: HTMLButtonElement): void;
};

const tones: Record<DeadlineState, StatusTone> = { upcoming: 'neutral', soon: 'warning', overdue: 'error', done: 'success' };
const icons: Record<DeadlineState, ComponentType<IconProps>> = {
  upcoming: Calendar, soon: Clock, overdue: CircleAlert, done: CircleCheck,
};

export function TaskRow({ title, moduleLabel, moduleColour, typeLabel, status, deadline, onAction, onOpen }: TaskRowProps) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const shown = deadlineDisplay(deadline, status, { now: new Date(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, dateFormat: 'compact' });
  const StateIcon = shown ? icons[shown.state] : null;
  const summary = <><span id={titleId} className={styles.title}>{title}</span>
    <span className={styles.meta}>{moduleLabel} · {typeLabel}</span></>;

  return <article className={styles.row} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <span className={styles.marker} aria-hidden="true" />
    {onOpen ? <AriaButton ref={trigger} data-row-trigger className={`${styles.summary} ${styles.openButton}`} aria-label={`Open ${title}`} aria-haspopup="dialog"
      onPress={() => { if (trigger.current) onOpen(trigger.current); }}>{summary}</AriaButton> : <div className={styles.summary}>{summary}</div>}
    <div className={styles.controls}>
      {shown && <StatusBadge tone={tones[shown.state]} icon={StateIcon && <StateIcon size={16} />}>
        <VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
      </StatusBadge>}
      <TaskActionMenu title={title} status={status} onAction={onAction} />
    </div>
  </article>;
}
