// Shared inline notice with a tone icon, optional live announcement and an action at the end that wraps when needed.
import type { ReactNode } from 'react';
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
        {icon ?? <ToneIcon size={20} />}
      </span>
      <div className={styles.content} data-has-action={action ? '' : undefined}>
        <div className={styles.message}>
          {title && <div className={styles.title}>{title}</div>}
          <div className={styles.body}>{children}</div>
        </div>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
