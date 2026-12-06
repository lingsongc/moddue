// Shared switch built on React Aria.
import type { ReactNode } from 'react';
import {
  Switch as AriaSwitch,
  type SwitchProps as AriaSwitchProps,
} from 'react-aria-components';
import styles from './Switch.module.css';

type SwitchProps = Omit<AriaSwitchProps, 'children' | 'className'> & {
  children: ReactNode;
};
export function Switch({ children, ...props }: SwitchProps) {
  return (
    <AriaSwitch {...props} className={styles.switch}>
      <span aria-hidden="true" className={styles.target}>
        <span className={styles.rail}><span className={styles.thumb} /></span>
      </span>
      <span className={styles.label}>{children}</span>
    </AriaSwitch>
  );
}
