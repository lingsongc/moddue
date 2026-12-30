// Task and event rows use columns when wide and a two-line summary beside the date when narrow.
import { useId, type CSSProperties, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import styles from './EntryRow.module.css';

type EntryRowProps = {
  title: string;
  moduleLabel: string;
  typeLabel: string;
  status: ReactNode;
  moduleColour: string | null;
  badge: ReactNode;
  menu: ReactNode;
  onOpen?(): void;
};

export function EntryRow({ title, moduleLabel, typeLabel, status, moduleColour, badge, menu, onOpen }: EntryRowProps) {
  const titleId = useId();
  const summary = <><span id={titleId} className={styles.title}>{title}</span>
    <span id={`${titleId}-meta`} className={styles.meta}><span className={styles.module}>{moduleLabel}</span><span className={styles.separator}> · </span><span className={styles.type}>{typeLabel}</span></span>
    <span id={`${titleId}-date`} className={styles.date}>{badge}</span><span id={`${titleId}-status`} className={styles.status}>{status}</span></>;

  return <article className={styles.row} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <span className={styles.marker} aria-hidden="true" />
    {onOpen ? <AriaButton data-row-trigger className={`${styles.summary} ${styles.openButton}`} aria-label={`Open ${title}`} aria-haspopup="dialog"
      aria-describedby={`${titleId}-meta ${titleId}-date ${titleId}-status`}
      onPress={onOpen}>{summary}</AriaButton> : <div className={styles.summary}>{summary}</div>}
    <div className={styles.menu}>{menu}</div>
  </article>;
}
