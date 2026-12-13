// An event's dates with its automatic status as a colour, icon and spoken label, for rows and cards.
import type { ComponentType } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { StatusBadge, type StatusTone } from '../../../components/StatusBadge/StatusBadge';
import type { EventWhen } from '../domain/event';
import { eventRangeText, eventStatus, eventStatusLabels, type EventStatus } from '../eventDisplay';

const badges: Record<EventStatus, { tone: StatusTone; icon: ComponentType<IconProps> }> = {
  upcoming: { tone: 'neutral', icon: Calendar },
  ongoing: { tone: 'info', icon: Clock },
  ended: { tone: 'success', icon: CircleCheck },
};

export function EventBadge({ when, now }: { when: EventWhen; now: Date }) {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const status = eventStatus(when, now, timeZone);
  const { tone, icon: Icon } = badges[status];
  return <StatusBadge tone={tone} icon={<Icon size={16} />}>
    <VisuallyHidden elementType="span">{eventStatusLabels[status]}: </VisuallyHidden>{eventRangeText(when, { now, timeZone })}
  </StatusBadge>;
}
