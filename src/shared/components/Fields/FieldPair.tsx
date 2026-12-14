// Two related fields side by side for as long as both fit, then stacked. The kind says how much room the fields need.
import type { ReactNode } from 'react';
import styles from './FieldPair.module.css';

type FieldPairProps = {
  /** Selectors, times and short text are compact; `date-time` is a date then a time; `dates` is two dates. */
  kind: 'compact' | 'date-time' | 'dates';
  children: ReactNode;
};

export function FieldPair({ kind, children }: FieldPairProps) {
  return <div className={styles.container}><div className={styles.pair} data-kind={kind}>{children}</div></div>;
}
