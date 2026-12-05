// Shared loading spinner, hidden from assistive technology unless labelled.
import type { CSSProperties } from 'react';
import styles from './Loading.module.css';

type SpinnerProps = {
  size?: number | string;
  label?: string;
};
export function Spinner({ size = 16, label }: SpinnerProps) {
  const dimension = typeof size === 'number' ? `${size}px` : size;
  const style = {
    '--spinner-size': dimension,
  } as CSSProperties;

  return (
    <svg
      className={styles.spinner}
      style={style}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      <rect className={styles.spinnerArc} x="2" y="2" width="12" height="12" rx="4.5" pathLength="100" />
    </svg>
  );
}
