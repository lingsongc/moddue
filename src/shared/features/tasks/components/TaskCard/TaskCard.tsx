// Two-row task card with a module strip, deadline badge and action menu.
import { useId, type CSSProperties } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { DeadlineBadge } from '../DeadlineBadge';
import { TaskActionMenu, type TaskAction } from '../TaskActionMenu';
import type { DeadlineFormat } from '../../deadlineDisplay';
import type { Deadline, TaskStatus } from '../../domain/task';
import styles from './TaskCard.module.css';

type TaskCardProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  deadlineFormat?: DeadlineFormat;
  now: Date;
  onAction(action: TaskAction): void;
  onOpen?(): void;
  isDisabled?: boolean;
};

export function TaskCard({ title, moduleLabel, moduleColour, typeLabel, status, deadline, deadlineFormat, now, onAction, onOpen, isDisabled }: TaskCardProps) {
  const titleId = useId();

  return <article className={styles.card} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <div className={styles.row}>
      {onOpen ? <AriaButton id={titleId} className={`${styles.title} ${styles.open}`} aria-label={`Open ${title}`}
        aria-haspopup="dialog" onPress={onOpen} isDisabled={isDisabled}>{title}</AriaButton>
        : <p id={titleId} className={styles.title}>{title}</p>}
      <TaskActionMenu title={title} status={status} onAction={onAction} isDisabled={isDisabled} />
    </div>
    <div className={styles.row}>
      <span className={styles.meta}>{moduleLabel} · {typeLabel}</span>
      {deadline && <span className={styles.deadline}><DeadlineBadge deadline={deadline} status={status} now={now} format={deadlineFormat} /></span>}
    </div>
  </article>;
}
