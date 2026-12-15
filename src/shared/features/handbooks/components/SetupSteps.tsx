// Numbered Handbook setup step markers. The horizontal form hides the labels visually but keeps them for assistive
// technology.
import { Check } from '@keyline-icons/react';
import { VisuallyHidden } from 'react-aria-components';
import styles from './SetupSteps.module.css';

export const setupSteps = ['Handbook details', 'Confirm periods', 'Special weeks', 'Set up timetable'];

export function SetupSteps({ current, orientation }: { current: number; orientation: 'vertical' | 'horizontal' }) {
  return (
    <ol className={`${styles.steps} ${styles[orientation]}`} aria-label="Setup progress">
      {setupSteps.map((label, index) => {
        const done = current > index + 1;
        return (
          <li key={label} aria-current={current === index + 1 ? 'step' : undefined}
            data-active={current === index + 1} data-done={done}>
            <span className={styles.number} aria-hidden="true">
              {done ? <Check size={16} /> : String(index + 1).padStart(2, '0')}
            </span>
            <span className={styles.label}>{label}{done && <VisuallyHidden elementType="span"> (completed)</VisuallyHidden>}</span>
          </li>
        );
      })}
    </ol>
  );
}
