// Shared list rows for settings-style pages: a titled group of full-width rows, each with an icon, a label, an optional
// value and, when it opens something, a chevron. A row without onPress only shows information. A destructive row uses the
// error colour; a pending row shows a spinner.
import { useId, type ReactNode, type Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ChevronRight } from '@keyline-icons/react';
import { Spinner } from '../Loading/Spinner';
import styles from './ListRow.module.css';

// With headingRef, the owner can move focus to the group's title, for example when the row it pressed disappears.
export function ListGroup({ title, headingRef, children }: { title: string; headingRef?: Ref<HTMLHeadingElement>; children: ReactNode }) {
  const id = useId();
  return <section className={styles.group} aria-labelledby={id}>
    <h2 ref={headingRef} id={id} tabIndex={headingRef ? -1 : undefined} className={styles.title}>{title}</h2>
    <div className={styles.rows}>{children}</div>
  </section>;
}

type ListRowProps = {
  icon: ReactNode;
  label: string;
  value?: string;
  opens?: boolean;
  tone?: 'default' | 'destructive';
  isPending?: boolean;
  isDisabled?: boolean;
  onPress?(): void;
};

export function ListRow({ icon, label, value, opens = false, tone = 'default', isPending = false, isDisabled = false, onPress }: ListRowProps) {
  if (!onPress) return <div className={styles.row} data-static="">
    <span className={styles.icon} aria-hidden="true">{icon}</span>
    <span className={styles.label}>{label}</span>
    {value && <span className={styles.value}>{value}</span>}
  </div>;
  return <AriaButton className={styles.row} data-tone={tone} isDisabled={isDisabled || isPending} onPress={onPress}
    aria-label={value ? `${label}, ${value}` : label}>
    <span className={styles.icon} aria-hidden="true">{isPending ? <Spinner size="20px" /> : icon}</span>
    <span className={styles.label}>{label}</span>
    {value && <span className={styles.value} aria-hidden="true">{value}</span>}
    {opens && <ChevronRight size={20} aria-hidden="true" className={styles.chevron} />}
  </AriaButton>;
}
