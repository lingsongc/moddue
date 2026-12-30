// A task's deadline with its urgency as a colour, icon and spoken label, for rows and cards.
import type { ComponentType } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleAlert, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { StatusBadge, type StatusTone } from '../../../components/StatusBadge/StatusBadge';
import { deadlineDisplay, type DeadlineFormat, type DeadlineState } from '../deadlineDisplay';
import type { Deadline, TaskStatus } from '../domain/task';
import styles from '../../entries/components/EntryRow/EntryRow.module.css';

type DeadlineBadgeProps = { deadline: Deadline | null; start?: Deadline | null; status: TaskStatus; now: Date; format?: DeadlineFormat; appearance?: 'badge' | 'plain' };

const badges: Record<DeadlineState, { tone: StatusTone; icon: ComponentType<IconProps> }> = {
  upcoming: { tone: 'neutral', icon: Calendar },
  soon: { tone: 'warning', icon: Clock },
  overdue: { tone: 'error', icon: CircleAlert },
  done: { tone: 'success', icon: CircleCheck },
};

export function DeadlineBadge({ deadline, start, status, now, format, appearance = 'badge' }: DeadlineBadgeProps) {
  const shown = deadlineDisplay(deadline, status, { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, format, start });
  if (!shown) return null;
  const { tone, icon: Icon } = badges[shown.state];
  if (appearance === 'plain') return <span className={styles.plainDate} data-tone={tone}>
    <Icon size={16} aria-hidden="true" /><VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
  </span>;
  return <StatusBadge tone={tone} icon={<Icon size={16} />}>
    <VisuallyHidden elementType="span">{shown.stateLabel}: </VisuallyHidden>{shown.text}
  </StatusBadge>;
}
