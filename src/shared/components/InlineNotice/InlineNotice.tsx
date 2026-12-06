// Shared inline notice with a tone icon and optional live announcement.
import type { ReactNode } from 'react';
import { Icon } from '../Icon';
import { statusToneIcons, type StatusTone } from '../StatusBadge/StatusBadge';
import styles from './InlineNotice.module.css';

type InlineNoticeProps = {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
  icon?: ReactNode;
  tone?: StatusTone;
  announcement?: 'off' | 'polite' | 'assertive';
};

export function InlineNotice({
  children, title, action, icon, tone = 'info', announcement = 'off',
}: InlineNoticeProps) {
  const ToneIcon = statusToneIcons[tone];
  const announcementProps = announcement === 'off'
    ? {}
    : {
      role: announcement === 'assertive' ? 'alert' as const : 'status' as const,
      'aria-live': announcement,
      'aria-atomic': true,
    };

  return (
    <div className={styles.notice} data-tone={tone} {...announcementProps}>
      <span className={styles.icon} aria-hidden="true">
        {icon ?? <Icon icon={ToneIcon} size={20} strokeWidth={2} />}
      </span>
      <div className={styles.content}>
        {title && <div className={styles.title}>{title}</div>}
        <div className={styles.body}>{children}</div>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
