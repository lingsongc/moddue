// An event's dates with its automatic status as a colour, icon and spoken label, for rows and cards.
import type { ComponentType } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Calendar, CircleCheck, Clock, type IconProps } from '@keyline-icons/react';
import { StatusBadge, type StatusTone } from '../../../components/StatusBadge/StatusBadge';
import type { EventWhen } from '../domain/event';
import { eventRangeText, eventShortText, eventStatus, eventStatusLabels, type EventStatus, type EventTextFormat } from '../eventDisplay';

const badges: Record<EventStatus, { tone: StatusTone; icon: ComponentType<IconProps> }> = {
  upcoming: { tone: 'neutral', icon: Calendar },
  ongoing: { tone: 'info', icon: Clock },
  ended: { tone: 'success', icon: CircleCheck },
};

// A short badge keeps the whole date and time for screen readers.
export function EventBadge({ when, now, format = 'full' }: { when: EventWhen; now: Date; format?: EventTextFormat }) {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const status = eventStatus(when, now, timeZone);
  const { tone, icon: Icon } = badges[status];
  const range = eventRangeText(when, { now, timeZone });
  return <StatusBadge tone={tone} icon={<Icon size={16} />}>
    {format === 'full' ? <><VisuallyHidden elementType="span">{eventStatusLabels[status]}: </VisuallyHidden>{range}</>
      : <><VisuallyHidden elementType="span">{eventStatusLabels[status]}: {range}</VisuallyHidden>
          <span aria-hidden="true">{eventShortText(when, format, timeZone)}</span></>}
  </StatusBadge>;
}
