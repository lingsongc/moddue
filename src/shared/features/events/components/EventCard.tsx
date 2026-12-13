// Event card with its dates, automatic status and actions.
import { EntryCard } from '../../entries/components/EntryCard/EntryCard';
import type { EventRecord } from '../domain/event';
import { EventActionMenu, type EventAction } from './EventActionMenu';
import { EventBadge } from './EventBadge';

type EventCardProps = {
  event: EventRecord;
  moduleLabel: string;
  moduleColour: string | null;
  now: Date;
  onAction(action: EventAction): void;
  onOpen?(): void;
  isDisabled?: boolean;
};

export function EventCard({ event, moduleLabel, now, onAction, ...layout }: EventCardProps) {
  return <EntryCard {...layout} title={event.title} meta={`${moduleLabel} · Event`} wideBadge
    badge={<EventBadge when={event.when} now={now} />}
    menu={<EventActionMenu title={event.title} onAction={onAction} isDisabled={layout.isDisabled} />} />;
}
