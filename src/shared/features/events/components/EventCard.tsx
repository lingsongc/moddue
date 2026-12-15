// Event card with its dates, automatic status and actions.
import { EntryCard } from '../../entries/components/EntryCard/EntryCard';
import type { EventRecord } from '../domain/event';
import { EventActionMenu, type EventAction } from './EventActionMenu';
import type { EventTextFormat } from '../eventDisplay';
import { EventBadge } from './EventBadge';

type EventCardProps = {
  event: EventRecord;
  moduleLabel: string;
  moduleColour: string | null;
  now: Date;
  format?: EventTextFormat;
  onAction(action: EventAction): void;
  onOpen?(): void;
  isDisabled?: boolean;
  hasConflicts?: boolean;
};

export function EventCard({ event, moduleLabel, now, format, onAction, hasConflicts, ...layout }: EventCardProps) {
  return <EntryCard {...layout} title={event.title} meta={`${moduleLabel} · Event`}
    badge={<EventBadge when={event.when} now={now} format={format} />}
    menu={<EventActionMenu title={event.title} onAction={onAction} hasConflicts={hasConflicts} isDisabled={layout.isDisabled} />} />;
}
