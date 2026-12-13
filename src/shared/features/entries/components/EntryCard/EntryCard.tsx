// Two-row card layout shared by tasks and events: a module strip, title, badge and action menu.
import { useId, type CSSProperties, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import styles from './EntryCard.module.css';

type EntryCardProps = {
  title: string;
  meta: string;
  moduleColour: string | null;
  badge: ReactNode;
  /** The badge can be long, so it moves to its own line when the card is narrow. */
  wideBadge?: boolean;
  menu: ReactNode;
  onOpen?(): void;
  isDisabled?: boolean;
};

export function EntryCard({ title, meta, moduleColour, badge, wideBadge, menu, onOpen, isDisabled }: EntryCardProps) {
  const titleId = useId();

  return <article className={styles.card} aria-labelledby={titleId}
    style={{ '--module-colour': moduleColour ? `var(--module-${moduleColour})` : undefined } as CSSProperties}>
    <div className={styles.row}>
      {onOpen ? <AriaButton id={titleId} className={`${styles.title} ${styles.open}`} aria-label={`Open ${title}`}
        aria-haspopup="dialog" onPress={onOpen} isDisabled={isDisabled}>{title}</AriaButton>
        : <p id={titleId} className={styles.title}>{title}</p>}
      {menu}
    </div>
    <div className={`${styles.row} ${wideBadge ? styles.wideBadge : ''}`}>
      <span className={styles.meta}>{meta}</span>
      {badge && <span className={styles.badge}>{badge}</span>}
    </div>
  </article>;
}
