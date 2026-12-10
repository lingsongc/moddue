// Shared inline notice with a tone icon and optional live announcement. Its action sits below the text, or at the end of a
// short message's line, wrapping below the text when the line runs out of room.
import type { ReactNode } from 'react';
import { statusToneIcons, type StatusTone } from '../StatusBadge/StatusBadge';
import styles from './InlineNotice.module.css';

type InlineNoticeProps = {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
  actionPlacement?: 'below' | 'end';
  icon?: ReactNode;
  tone?: StatusTone;
  announcement?: 'off' | 'polite' | 'assertive';
};

export function InlineNotice({
  children, title, action, actionPlacement = 'below', icon, tone = 'info', announcement = 'off',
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
      <div className={styles.content} data-action-placement={action ? actionPlacement : undefined}>
        {title && <div className={styles.title}>{title}</div>}
        <div className={styles.body}>{children}</div>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
