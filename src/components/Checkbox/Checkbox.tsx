// Shared checkbox built on React Aria.
import type { ReactNode } from 'react';
import {
  Checkbox as AriaCheckbox,
  type CheckboxProps as AriaCheckboxProps,
} from 'react-aria-components';
import styles from './Checkbox.module.css';

type CheckboxProps = Omit<AriaCheckboxProps, 'children' | 'className'> & {
  children: ReactNode;
};

export function Checkbox({ children, ...props }: CheckboxProps) {
  return (
    <AriaCheckbox {...props} className={styles.checkbox}>
      <span aria-hidden="true" className={styles.target}>
        <span className={styles.indicator}>
          <svg className={styles.checkmark} viewBox="0 0 16 16" focusable="false">
            <path d="m3.25 8.25 3 3 6.5-6.5" />
          </svg>
          <span className={styles.mixedMark} />
        </span>
      </span>
      <span className={styles.label}>{children}</span>
    </AriaCheckbox>
  );
}
