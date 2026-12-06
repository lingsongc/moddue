// Shared status badge and the icon for each status tone.
import type { ReactNode } from 'react';
import {
  TriangleAlert,
  Circle,
  CircleCheck,
  CircleX,
  Info,
} from '@keyline-icons/react';
import { Icon } from '../Icon';
import styles from './StatusBadge.module.css';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

type StatusBadgeProps = {
  children: ReactNode;
  icon?: ReactNode;
  tone?: StatusTone;
};

export const statusToneIcons = {
  neutral: Circle,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleX,
};
export function StatusBadge({ children, icon, tone = 'neutral' }: StatusBadgeProps) {
  const ToneIcon = statusToneIcons[tone];

  return (
    <span className={styles.badge} data-tone={tone}>
      <span className={styles.icon} aria-hidden="true">
        {icon ?? <Icon icon={ToneIcon} size={16} strokeWidth={2} />}
      </span>
      <span className={styles.label}>{children}</span>
    </span>
  );
}
