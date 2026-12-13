// Unboxed task row for lists, with a module marker, deadline and accessible status actions.
import { useId, type CSSProperties } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { DeadlineBadge } from '../DeadlineBadge';
import { TaskActionMenu, type TaskAction } from '../TaskActionMenu';
import type { Deadline, TaskStatus } from '../../domain/task';
import styles from './TaskRow.module.css';

type TaskRowProps = {
  title: string;
  moduleLabel: string;
  moduleColour: string | null;
  typeLabel: string;
  status: TaskStatus;
  deadline: Deadline | null;
  now: Date;
  onAction(action: TaskAction): void;
  onOpen?(): void;
};

export function TaskRow({ title, moduleLabel, moduleColour, typeLabel, status, deadline, now, onAction, onOpen }: TaskRowProps) {
  const titleId = useId();
  const summary = <><span id={titleId} className={styles.title}>{title}</span>
    <span className={styles.meta}>{moduleLabel} · {typeLabel}</span></>;

  return <article className={styles.row} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <span className={styles.marker} aria-hidden="true" />
    {onOpen ? <AriaButton data-row-trigger className={`${styles.summary} ${styles.openButton}`} aria-label={`Open ${title}`} aria-haspopup="dialog"
      onPress={onOpen}>{summary}</AriaButton> : <div className={styles.summary}>{summary}</div>}
    <div className={styles.controls}>
      <DeadlineBadge deadline={deadline} status={status} now={now} format="compact" />
      <TaskActionMenu title={title} status={status} onAction={onAction} />
    </div>
  </article>;
}
