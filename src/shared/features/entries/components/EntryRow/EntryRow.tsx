// Unboxed list row layout shared by tasks and events: a module marker, summary, badge and action menu.
import { useId, type CSSProperties, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import styles from './EntryRow.module.css';

type EntryRowProps = {
  title: string;
  meta: string;
  moduleColour: string | null;
  badge: ReactNode;
  /** The badge can be long, so it moves under the title when the list is narrow. */
  wideBadge?: boolean;
  menu: ReactNode;
  onOpen?(): void;
};

export function EntryRow({ title, meta, moduleColour, badge, wideBadge, menu, onOpen }: EntryRowProps) {
  const titleId = useId();
  const summary = <><span id={titleId} className={styles.title}>{title}</span>
    <span className={styles.meta}>{meta}</span></>;

  return <article className={`${styles.row} ${wideBadge ? styles.wideBadge : ''}`} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <span className={styles.marker} aria-hidden="true" />
    {onOpen ? <AriaButton data-row-trigger className={`${styles.summary} ${styles.openButton}`} aria-label={`Open ${title}`} aria-haspopup="dialog"
      onPress={onOpen}>{summary}</AriaButton> : <div className={styles.summary}>{summary}</div>}
    <div className={styles.badge}>{badge}</div>
    <div className={styles.menu}>{menu}</div>
  </article>;
}
